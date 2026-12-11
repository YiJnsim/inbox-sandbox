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
 * - 由任意一次读取触发，跨 tick 只写一次，不需要后台定时器。
 */
export async function advanceRun(
  prisma: PrismaClient,
  run: Run,
  config: AdvanceConfig
): Promise<{ run: Run; clock: ClockSnapshot }> {
  const clock = computeClock(run.startedAt, config.clock);
  const alreadyDone = clock.tick <= run.currentTick && (!clock.finished || run.status === "finished");
  if (alreadyDone) return { run, clock };

  try {
    return await prisma.$transaction(async (tx) => {
      const fresh = await tx.run.findUniqueOrThrow({ where: { id: run.id }, include: { state: true } });
      const freshClock = computeClock(fresh.startedAt, config.clock);
      if (freshClock.tick <= fresh.currentTick && (!freshClock.finished || fresh.status === "finished")) {
        return { run: fresh, clock: freshClock };
      }

      const marketConfig = config.market ?? DEFAULT_MARKET;
      const coupling = config.coupling ?? DEFAULT_COUPLING;
      const ticksPerQuarter = Math.max(1, config.clock.ticksPerQuarter);

      const stateRow = await tx.runState.findUnique({ where: { runId: fresh.id } });
      if (!stateRow) throw new Error("对局缺少状态记录");
      const state = parseStateOrThrow(stateRow.state);

      let market = (fresh.market as MarketSnapshot | null) ?? { demand: 0, lastTick: fresh.currentTick, lastRevenue: 0 };

      let seq = fresh.eventSeq;
      const events: Prisma.RunEventCreateManyInput[] = [];
      let lastSettledRevenue = 0;

      for (let tick = fresh.currentTick + 1; tick <= freshClock.tick; tick += 1) {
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
          lastSettledRevenue = state.business.Revenue ?? 0;
          events.push({
            runId: fresh.id,
            seq: (seq += 1),
            kind: "quarter",
            tick,
            quarter: Math.min(endedQuarter, config.clock.quarters),
            payload: { endedQuarter, revenue: lastSettledRevenue }
          });
          state.business.Revenue = 0;
        }
      }

      let status = fresh.status;
      if (freshClock.finished && fresh.status !== "finished") {
        events.push({
          runId: fresh.id,
          seq: (seq += 1),
          kind: "finished",
          tick: freshClock.tick,
          quarter: freshClock.quarter,
          payload: { quarters: config.clock.quarters, finalQuarterRevenue: lastSettledRevenue }
        });
        status = "finished";
      }

      const validated = parseStateOrThrow(state);

      if (events.length > 0) {
        await tx.runEvent.createMany({ data: events });
      }

      await tx.runState.update({ where: { runId: fresh.id }, data: { state: validated as unknown as Prisma.InputJsonValue } });

      const updated = await tx.run.update({
        where: { id: fresh.id },
        data: {
          currentTick: freshClock.tick,
          currentQuarter: freshClock.quarter,
          eventSeq: seq,
          market: market as unknown as Prisma.InputJsonValue,
          status,
          finishedAt:
            status === "finished"
              ? new Date(fresh.startedAt.getTime() + freshClock.totalTicks * freshClock.tickMs)
              : fresh.finishedAt
        }
      });

      if (status === "finished") {
        await tx.delivery.updateMany({ where: { runId: fresh.id, status: "pending" }, data: { status: "expired" } });
      }

      return { run: updated, clock: freshClock };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const fresh = await prisma.run.findUniqueOrThrow({ where: { id: run.id } });
      return { run: fresh, clock: computeClock(fresh.startedAt, config.clock) };
    }
    throw error;
  }
}