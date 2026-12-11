import { Prisma, type PrismaClient, type Run } from "@prisma/client";

import { computeClock, type ClockConfig, type ClockSnapshot } from "./clock";
import { DEFAULT_COUPLING, deliveryEffFor, type CouplingConfig } from "./coupling";
import { DEFAULT_MARKET, demandFor, revenueFor, type MarketConfig, type MarketSnapshot } from "./market";
import { parseStateOrThrow } from "./state-schema";

export interface AdvanceConfig {
  clock: ClockConfig;
  market?: MarketConfig;
  coupling?: CouplingConfig;
}

/**
 * 把对局推进到当前服务端时间：
 * - 补齐跨过的 tick、季度事件与结束状态；
 * - 每 tick 按市场规则结算营收（需求 × 份额 × 单价 × 交付效率），季末结算归零；
 * - 按计划时刻投递触发器事件（run_event kind=delivered），同一事件每局只投一次；
 * - 由任意一次读取触发，没有变化时不写库。
 */
export async function advanceRun(
  prisma: PrismaClient,
  run: Run,
  config: AdvanceConfig
): Promise<{ run: Run; clock: ClockSnapshot }> {
  try {
    return await prisma.$transaction(async (tx) => {
      const fresh = await tx.run.findUniqueOrThrow({ where: { id: run.id }, include: { state: true } });
      const clock = computeClock(fresh.startedAt, config.clock);

      const marketConfig = config.market ?? DEFAULT_MARKET;
      const coupling = config.coupling ?? DEFAULT_COUPLING;
      const ticksPerQuarter = Math.max(1, config.clock.ticksPerQuarter);
      const totalMs = clock.totalTicks * clock.tickMs;

      const tickAdvanced = clock.tick > fresh.currentTick;

      let seq = fresh.eventSeq;
      const events: Prisma.RunEventCreateManyInput[] = [];
      let market = (fresh.market as MarketSnapshot | null) ?? { demand: 0, lastTick: fresh.currentTick, lastRevenue: 0 };
      let state: ReturnType<typeof parseStateOrThrow> | null = null;

      if (tickAdvanced) {
        const stateRow = await tx.runState.findUnique({ where: { runId: fresh.id } });
        if (!stateRow) throw new Error("对局缺少状态记录");
        state = parseStateOrThrow(stateRow.state);

        for (let tick = fresh.currentTick + 1; tick <= clock.tick; tick += 1) {
          const quarter = Math.min(Math.floor((tick - 1) / ticksPerQuarter) + 1, config.clock.quarters);

          // 交付效率按季冻结：第 1 季用开局值，之后每个财季开始时用当时的组织状态重算（跨季滞后）
          if (tick > 1 && (tick - 1) % ticksPerQuarter === 0) {
            state.business.DeliveryEff = deliveryEffFor(state, coupling);
          }

          const demand = demandFor(fresh.seed, tick, marketConfig, ticksPerQuarter);
          const revenue = revenueFor(demand, state, marketConfig.price);

          state.business.Revenue = (state.business.Revenue ?? 0) + revenue;
          market = { demand, lastTick: tick, lastRevenue: revenue };

          events.push({ runId: fresh.id, seq: (seq += 1), kind: "tick", tick, quarter, payload: { demand, revenue } });

          if (tick % ticksPerQuarter === 0) {
            const endedQuarter = tick / ticksPerQuarter;
            const quarterRevenue = state.business.Revenue ?? 0;
            events.push({
              runId: fresh.id,
              seq: (seq += 1),
              kind: "quarter",
              tick,
              quarter: Math.min(endedQuarter, config.clock.quarters),
              payload: { endedQuarter, revenue: quarterRevenue }
            });
            state.business.Revenue = 0;
          }
        }
      }

      // 事件引擎（S3.6）：按服务端计划时刻投递 start 触发器事件
      const eventDefs = await tx.eventDef.findMany({ where: { versionId: fresh.versionId } });
      const existingDeliveries = await tx.delivery.findMany({
        where: { runId: fresh.id },
        select: { eventDefId: true, deliverySeq: true }
      });
      const delivered = new Set(existingDeliveries.map((item) => item.eventDefId));
      let deliverySeq = existingDeliveries.reduce((max, item) => Math.max(max, item.deliverySeq), 0);
      let deliveredAny = false;

      const dueEvents = eventDefs
        .map((eventDef) => {
          const trigger = eventDef.trigger as { kind?: string; delay_sec?: number } | null;
          // 兼容历史数据：未声明 trigger 的事件按 start/0 秒投递
          const triggerKind = trigger?.kind ?? "start";
          return { eventDef, triggerKind, delayMs: Math.max(0, trigger?.delay_sec ?? 0) * 1000 };
        })
        .filter((item) => item.triggerKind === "start" && item.delayMs <= clock.elapsedMs)
        .sort((a, b) => a.delayMs - b.delayMs || a.eventDef.id.localeCompare(b.eventDef.id));

      for (const { eventDef, delayMs } of dueEvents) {
        if (delivered.has(eventDef.id)) continue;

        deliverySeq += 1;
        const deadlineAtMs = Math.min(delayMs + eventDef.responseWindowSec * 1000, totalMs);

        await tx.delivery.create({
          data: {
            runId: fresh.id,
            eventDefId: eventDef.id,
            deliverySeq,
            deliveredAtMs: delayMs,
            deadlineAtMs,
            status: "pending"
          }
        });

        events.push({
          runId: fresh.id,
          seq: (seq += 1),
          kind: "delivered",
          tick: clock.tick,
          quarter: clock.quarter,
          payload: { eventDefId: eventDef.id, deliverySeq, deliveredAtMs: delayMs }
        });
        delivered.add(eventDef.id);
        deliveredAny = true;
      }

      // 分支触发（S3.7）：选项作答后按 delay 投递后续事件
      const dueScheduled = await tx.scheduledTrigger.findMany({
        where: { runId: fresh.id, status: "pending", dueAtMs: { lte: clock.elapsedMs } },
        orderBy: { dueAtMs: "asc" }
      });

      for (const scheduled of dueScheduled) {
        const eventDef = eventDefs.find((item) => item.id === scheduled.eventDefId);
        if (!eventDef) {
          await tx.scheduledTrigger.update({ where: { id: scheduled.id }, data: { status: "cancelled" } });
          continue;
        }

        deliverySeq += 1;
        const deadlineAtMs = Math.min(scheduled.dueAtMs + eventDef.responseWindowSec * 1000, totalMs);

        await tx.delivery.create({
          data: {
            runId: fresh.id,
            eventDefId: eventDef.id,
            deliverySeq,
            deliveredAtMs: scheduled.dueAtMs,
            deadlineAtMs,
            status: "pending"
          }
        });

        await tx.scheduledTrigger.update({ where: { id: scheduled.id }, data: { status: "delivered" } });

        events.push({
          runId: fresh.id,
          seq: (seq += 1),
          kind: "delivered",
          tick: clock.tick,
          quarter: clock.quarter,
          payload: {
            eventDefId: eventDef.id,
            deliverySeq,
            deliveredAtMs: scheduled.dueAtMs,
            sourceDeliveryId: scheduled.sourceDeliveryId
          }
        });
        deliveredAny = true;
      }

      let status = fresh.status;
      const newlyFinished = clock.finished && fresh.status !== "finished";
      if (newlyFinished) {
        events.push({
          runId: fresh.id,
          seq: (seq += 1),
          kind: "finished",
          tick: clock.tick,
          quarter: clock.quarter,
          payload: { quarters: config.clock.quarters }
        });
        status = "finished";
      }

      if (!tickAdvanced && !deliveredAny && !newlyFinished) {
        return { run: fresh, clock };
      }

      if (events.length > 0) {
        await tx.runEvent.createMany({ data: events });
      }

      if (tickAdvanced && state) {
        const validated = parseStateOrThrow(state);
        await tx.runState.update({
          where: { runId: fresh.id },
          data: { state: validated as unknown as Prisma.InputJsonValue }
        });
      }

      const updated = await tx.run.update({
        where: { id: fresh.id },
        data: {
          currentTick: clock.tick,
          currentQuarter: clock.quarter,
          eventSeq: seq,
          market: market as unknown as Prisma.InputJsonValue,
          status,
          finishedAt:
            status === "finished"
              ? new Date(fresh.startedAt.getTime() + clock.totalTicks * clock.tickMs)
              : fresh.finishedAt
        }
      });

      if (status === "finished") {
        await tx.delivery.updateMany({ where: { runId: fresh.id, status: "pending" }, data: { status: "expired" } });
      }

      return { run: updated, clock };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const fresh = await prisma.run.findUniqueOrThrow({ where: { id: run.id } });
      return { run: fresh, clock: computeClock(fresh.startedAt, config.clock) };
    }
    throw error;
  }
}