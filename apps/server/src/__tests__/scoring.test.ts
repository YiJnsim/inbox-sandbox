import { describe, expect, it } from "vitest";

import { DEMO_TIME_BANDS, type TimeBand } from "../runs/demo-version";
import { normalizeKeyScore, rawKeyScore, timeScoreFor } from "../runs/scoring";

describe("S2.3 时间档与键表归一化（纯函数）", () => {
  it("默认时间档：30s 内 1.00，120s 内 0.70，更慢 0.30", () => {
    expect(timeScoreFor(0, DEMO_TIME_BANDS)).toBe(1);
    expect(timeScoreFor(29_999, DEMO_TIME_BANDS)).toBe(1);
    expect(timeScoreFor(30_000, DEMO_TIME_BANDS)).toBe(1);
    expect(timeScoreFor(30_001, DEMO_TIME_BANDS)).toBe(0.7);
    expect(timeScoreFor(120_000, DEMO_TIME_BANDS)).toBe(0.7);
    expect(timeScoreFor(120_001, DEMO_TIME_BANDS)).toBe(0.3);
    expect(timeScoreFor(999_999, DEMO_TIME_BANDS)).toBe(0.3);
  });

  it("时间档来自配置：同一用时在不同档位下得分不同", () => {
    const strict: TimeBand[] = [
      { throughMs: 5_000, score: 1 },
      { throughMs: null, score: 0.2 }
    ];
    const loose: TimeBand[] = [
      { throughMs: 60_000, score: 1 },
      { throughMs: null, score: 0.2 }
    ];

    expect(timeScoreFor(20_000, strict)).toBe(0.2);
    expect(timeScoreFor(20_000, loose)).toBe(1);
  });

  it("键表归一化：lo/hi 由合法选项集合固定，超出范围会被 clip", () => {
    expect(normalizeKeyScore(2, [-2, 2, 3])).toBeCloseTo(0.8, 5);
    expect(normalizeKeyScore(-2, [-2, 2, 3])).toBe(0);
    expect(normalizeKeyScore(3, [-2, 2, 3])).toBe(1);
    expect(normalizeKeyScore(5, [-2, 2, 3])).toBe(1);
    expect(normalizeKeyScore(-9, [-2, 2, 3])).toBe(0);
    expect(normalizeKeyScore(1, [1, 1])).toBe(0.5);
  });

  it("原始键分是多技能贡献之和", () => {
    expect(rawKeyScore({ a: 1, b: 2, c: -1 })).toBe(2);
    expect(rawKeyScore({})).toBe(0);
  });
});
