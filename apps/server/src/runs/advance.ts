import { Prisma, type PrismaClient, type Run } from "@prisma/client";

import { computeClock, type ClockConfig, type ClockSnapshot } from "./clock";

/**
 * 把对局推进到当前服务端时间：补齐跨过的 tick、季度事件与结束状态。
 * 由任意一次读取触发（前端每秒轮询），不需要后台定时器；跨 tick 只写一次。
 */
export async function advanceRun(
  prisma: PrismaClient,
  run: Run,
  config: ClockConfig
): Promise<{ run: Run; clock: ClockSnapshot }> {
  const clock = computeClock(run.startedAt, config);
  const alreadyDone = clock.tick <= run.currentTick && (!clock.finished || run.status === "finished");
  if (alreadyDone) return { run, clock };

  try {
    return await prisma.$transaction(async (tx) => {
      const fresh = await tx.run.findUniqueOrThrow({ where: { id: run.id } });
      const freshClock = computeClock(fresh.startedAt, config);
      if (freshClock.tick <= fresh.currentTick && (!freshClock.finished || fresh.status === "finished")) {
        return { run: fresh, clock: freshClock };
      }

      let seq = fresh.eventSeq;
      const events: Prisma.RunEventCreateManyInput[] = [];

      for (let tick = fresh.currentTick + 1; tick <= freshClock.tick; tick += 1) {
        const quarter = Math.min(Math.floor((tick - 1) / config.ticksPerQuarter) + 1, config.quarters);
        events.push({ runId: fresh.id, seq: (seq += 1), kind: "tick", tick, quarter });

        if (tick % config.ticksPerQuarter === 0 && tick < freshClock.totalTicks) {
          const endedQuarter = tick / config.ticksPerQuarter;
          events.push({
            runId: fresh.id,
            seq: (seq += 1),
            kind: "quarter",
            tick,
            quarter: endedQuarter,
            payload: { endedQuarter }
          });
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
          payload: { quarters: config.quarters }
        });
        status = "finished";
      }

      if (events.length > 0) {
        await tx.runEvent.createMany({ data: events });
      }

      const updated = await tx.run.update({
        where: { id: fresh.id },
        data: {
          currentTick: freshClock.tick,
          currentQuarter: freshClock.quarter,
          eventSeq: seq,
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
      return { run: fresh, clock: computeClock(fresh.startedAt, config) };
    }
    throw error;
  }
}
