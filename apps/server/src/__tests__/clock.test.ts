import { describe, expect, it } from "vitest";

import { computeClock } from "../runs/clock";

const config = { quarters: 4, tickUnit: "week" as const, ticksPerQuarter: 6, tickSeconds: 5 };
const startedAt = new Date("2026-01-01T00:00:00.000Z");
const at = (ms: number) => new Date(startedAt.getTime() + ms);

describe("S3.3 服务端时钟推导", () => {
  it("开局：第 1 季、tick 0、下一 tick 5 秒、本季 30 秒", () => {
    const clock = computeClock(startedAt, config, startedAt.getTime());
    expect(clock).toMatchObject({ quarter: 1, tick: 0, elapsedMs: 0, nextTickAtMs: 5000, quarterEndsAtMs: 30000, finished: false });
  });

  it("tick 边界：5000ms → tick 1；29999ms → tick 5", () => {
    expect(computeClock(startedAt, config, at(5000).getTime()).tick).toBe(1);
    expect(computeClock(startedAt, config, at(29999).getTime()).tick).toBe(5);
  });

  it("季边界：30000ms → 第 2 季，本季结束于 60 秒", () => {
    const clock = computeClock(startedAt, config, at(30000).getTime());
    expect(clock.quarter).toBe(2);
    expect(clock.tick).toBe(6);
    expect(clock.quarterEndsAtMs).toBe(60000);
  });

  it("第 4 季结束：finished，下一 tick 与本季结束都为 null", () => {
    const clock = computeClock(startedAt, config, at(120000).getTime());
    expect(clock.finished).toBe(true);
    expect(clock.tick).toBe(24);
    expect(clock.quarter).toBe(4);
    expect(clock.nextTickAtMs).toBeNull();
    expect(clock.quarterEndsAtMs).toBeNull();
  });

  it("超过总时长：elapsed 截断到总时长，不产生负数倒计时", () => {
    const clock = computeClock(startedAt, config, at(999999).getTime());
    expect(clock.elapsedMs).toBe(120000);
    expect(clock.finished).toBe(true);
  });
});
