import { Prisma, type PrismaClient, type Run } from "@prisma/client";

import { computeClock, type ClockConfig, type ClockSnapshot } from "./clock";
import { DEFAULT_COUPLING, deliveryEffFor, type CouplingConfig } from "./coupling";
import { ACTIVE_MODULE_IDS } from "../modules/registry";
import { DEMO_TIME_BANDS, type TimeBand } from "./demo-version";
import { DEFAULT_MARKET, demandFor, hashUnit, revenueFor, type MarketConfig, type MarketSnapshot } from "./market";
import { parseStateOrThrow } from "./state-schema";

export interface AdvanceConfig {
  clock: ClockConfig;
  market?: MarketConfig;
  coupling?: CouplingConfig;
  crisisProbability?: number;
  timeBands?: TimeBand[];
}

/**
 * 把对局推进到当前服务端时间：
 * - 补齐跨过的 tick、季度事件与结束状态（全部由服务端时钟推导，与轮询频率无关）；
 * - 每 tick 结算营收，季末结算归零；
 * - 按计划时刻投递 start 事件与分支事件；
 * - 每季评估一次危机（确定性随机，危机子流）；
 * - 过期未答的实例写入低分记录（键表 0、最后一档时间分），不伪造选项。
 */
export async function advanceRun(
  prisma: PrismaClient,
  run: Run,
  config: AdvanceConfig
): Promise<{ run: Run; clock: ClockSnapshot }> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const fresh = await tx.run.findUniqueOrThrow({ where: { id: run.id }, include: { state: true } });
          const clock = computeClock(fresh.startedAt, config.clock);

          const marketConfig = config.market ?? DEFAULT_MARKET;
          const coupling = config.coupling ?? DEFAULT_COUPLING;
          const ticksPerQuarter = Math.max(1, config.clock.ticksPerQuarter);
          const totalMs = clock.totalTicks * clock.tickMs;
          const context = fresh.frozenContext as {
            enabledModules?: string[];
            plan?: { ids: string[]; deviation: unknown } | null;
          } | null;
          const enabledModules = new Set(context?.enabledModules ?? ACTIVE_MODULE_IDS);
          const planIds = Array.isArray(context?.plan?.ids) ? new Set(context.plan!.ids) : null;

          const lowestTimeScore = (config.timeBands ?? DEMO_TIME_BANDS).at(-1)?.score ?? 0;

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

              // 交付效率按季冻结：第 1 季用开局值，之后每个财季开始时重算（跨季滞后）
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

          const eventDefs = await tx.eventDef.findMany({ where: { versionId: fresh.versionId } });

          // deck 事件没有契约内延迟：由服务端按库内顺序给稳定档位（45s 起，每档 10s）
          const deckDefs = eventDefs
            .filter((eventDef) => (eventDef.trigger as { kind?: string } | null)?.kind === "deck")
            .sort((a, b) => a.id.localeCompare(b.id));
          const deckAtMs = new Map(deckDefs.map((eventDef, index) => [eventDef.id, 45_000 + index * 10_000]));
          const existingDeliveries = await tx.delivery.findMany({
            where: { runId: fresh.id },
            select: { eventDefId: true, deliverySeq: true }
          });
          const delivered = new Set(existingDeliveries.map((item) => item.eventDefId));
          let deliverySeq = existingDeliveries.reduce((max, item) => Math.max(max, item.deliverySeq), 0);
          let deliveredAny = false;

          // 1) 计划时刻事件（start 触发器），按计划时间排序
          const dueEvents = eventDefs
            .map((eventDef) => {
              const trigger = eventDef.trigger as { kind?: string; delay_sec?: number } | null;
              const triggerKind = trigger?.kind ?? "start";
              const delayMs =
                triggerKind === "deck"
                  ? (deckAtMs.get(eventDef.id) ?? 45_000)
                  : Math.max(0, trigger?.delay_sec ?? 0) * 1000;
              return { eventDef, triggerKind, delayMs };
            })
            .filter((item) => {
              if (item.triggerKind !== "start" && item.triggerKind !== "deck") return false;
              if (item.delayMs > clock.elapsedMs) return false;
              if (!enabledModules.has(item.eventDef.module)) return false;
              if (planIds) return planIds.has(item.eventDef.id);
              return item.triggerKind === "start";
            })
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

          // 2) 每季危机评估（危机子流，每季一次、确定性）
          const crisisDef = eventDefs.find((eventDef) => {
            const trigger = eventDef.trigger as { kind?: string } | null;
            return trigger?.kind === "quarterCrisis";
          });
          if (crisisDef && enabledModules.has(crisisDef.module) && (!planIds || planIds.has(crisisDef.id))) {
            const checks = await tx.runEvent.findMany({ where: { runId: fresh.id, kind: "crisis_check" } });
            const checkedQuarters = new Set(
              checks.map((check) => (check.payload as { quarter?: number } | null)?.quarter).filter(Boolean)
            );
            const probability = Math.min(1, Math.max(0, config.crisisProbability ?? 1));

            for (let quarter = 1; quarter <= config.clock.quarters; quarter += 1) {
              const boundaryTick = quarter * ticksPerQuarter;
              if (boundaryTick > clock.tick || checkedQuarters.has(quarter)) continue;

              const roll = hashUnit(fresh.seed, `crisis:${quarter}`);
              const hit = roll < probability;
              events.push({
                runId: fresh.id,
                seq: (seq += 1),
                kind: "crisis_check",
                tick: boundaryTick,
                quarter,
                payload: { quarter, roll, hit, delivered: hit && !delivered.has(crisisDef.id) }
              });
              checkedQuarters.add(quarter);

              if (hit && !delivered.has(crisisDef.id)) {
                deliverySeq += 1;
                const deliveredAtMs = boundaryTick * clock.tickMs;
                const deadlineAtMs = Math.min(deliveredAtMs + crisisDef.responseWindowSec * 1000, totalMs);
                await tx.delivery.create({
                  data: {
                    runId: fresh.id,
                    eventDefId: crisisDef.id,
                    deliverySeq,
                    deliveredAtMs,
                    deadlineAtMs,
                    status: "pending"
                  }
                });
                events.push({
                  runId: fresh.id,
                  seq: (seq += 1),
                  kind: "delivered",
                  tick: boundaryTick,
                  quarter,
                  payload: { eventDefId: crisisDef.id, deliverySeq, deliveredAtMs, via: "quarterCrisis" }
                });
                delivered.add(crisisDef.id);
                deliveredAny = true;
              }
            }
          }

          // 3) 分支触发事件
          const dueScheduled = await tx.scheduledTrigger.findMany({
            where: { runId: fresh.id, status: "pending", dueAtMs: { lte: clock.elapsedMs } },
            orderBy: { dueAtMs: "asc" }
          });

          for (const scheduled of dueScheduled) {
            const eventDef = eventDefs.find((item) => item.id === scheduled.eventDefId);
            if (!eventDef || !enabledModules.has(eventDef.module)) {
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
              payload: { eventDefId: eventDef.id, deliverySeq, deliveredAtMs: scheduled.dueAtMs, sourceDeliveryId: scheduled.sourceDeliveryId }
            });
            deliveredAny = true;
          }

          // 4) 过期未答：写入低分记录（键表 0、最后一档时间分），不伪造选项
          const expirable = await tx.delivery.findMany({
            where: { runId: fresh.id, status: "pending", deadlineAtMs: { lte: clock.elapsedMs } }
          });
          for (const delivery of expirable) {
            await tx.delivery.update({ where: { id: delivery.id }, data: { status: "expired" } });
            await tx.expiredInstance.createMany({
              data: [
                {
                  runId: fresh.id,
                  deliveryId: delivery.id,
                  keyScore: 0,
                  timeScore: lowestTimeScore,
                  expiredAtMs: delivery.deadlineAtMs
                }
              ],
              skipDuplicates: true
            });
            events.push({
              runId: fresh.id,
              seq: (seq += 1),
              kind: "expired",
              tick: clock.tick,
              quarter: clock.quarter,
              payload: { deliveryId: delivery.id, keyScore: 0, timeScore: lowestTimeScore }
            });
            deliveredAny = true;
          }

          // 配比计划与偏离日志（计划在开局冻结，投递严格按计划）
          if (context?.plan) {
            const existingPlan = await tx.runEvent.findFirst({ where: { runId: fresh.id, kind: "mix_plan" } });
            if (!existingPlan) {
              events.push({
                runId: fresh.id,
                seq: (seq += 1),
                kind: "mix_plan",
                tick: clock.tick,
                quarter: clock.quarter,
                payload: { ids: context.plan.ids, deviation: context.plan.deviation } as Prisma.InputJsonValue
              });
            }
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

          // 实际投递与计划对齐：结束前计划内未投递的事件记为偏离
          if (status === "finished" && context?.plan) {
            const deliveredRows = await tx.delivery.findMany({ where: { runId: fresh.id }, select: { eventDefId: true } });
            const deliveredIds = new Set(deliveredRows.map((row) => row.eventDefId));
            const missing = context.plan.ids.filter((id) => !deliveredIds.has(id));
            if (missing.length > 0) {
              events.push({
                runId: fresh.id,
                seq: (seq += 1),
                kind: "mix_deviation",
                tick: clock.tick,
                quarter: clock.quarter,
                payload: { planned: context.plan.ids, missing }
              });
            }
          }

          // 结束时把所有未答实例标记过期（低分记录由下一次读取补齐）
          if (status === "finished") {
            await tx.delivery.updateMany({ where: { runId: fresh.id, status: "pending" }, data: { status: "expired" } });
          }

          return { run: updated, clock };
        }
      );
    } catch (error) {
      lastError = error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) {
        continue;
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const fresh = await prisma.run.findUniqueOrThrow({ where: { id: run.id } });
        return { run: fresh, clock: computeClock(fresh.startedAt, config.clock) };
      }
      throw error;
    }
  }

  throw lastError;
}