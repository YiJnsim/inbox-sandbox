import { describe, expect, it } from "vitest";

import { DEFAULT_MARKET, demandFor, hashUnit, revenueFor } from "../runs/market";

const config = { baseDemand: 1000, seasonality: 0.25, noise: 0.1, price: 0.5 };

describe("S3.4 市场规则（纯函数）", () => {
  it("噪声只依赖 (种子, tick)：同输入同输出，范围在 [0,1)", () => {
    const a = hashUnit("88421", 7);
    const b = hashUnit("88421", 7);
    const c = hashUnit("88421", 8);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
  });

  it("需求可复现，且不同种子会产生差异", () => {
    expect(demandFor("seed-A", 3, config, 6)).toBe(demandFor("seed-A", 3, config, 6));
    expect(demandFor("seed-A", 3, config, 6)).not.toBe(demandFor("seed-B", 3, config, 6));
  });

  it("需求落在季节与噪声的合理区间内", () => {
    for (let tick = 1; tick <= 24; tick += 1) {
      const demand = demandFor("seed-A", tick, config, 6);
      expect(demand).toBeGreaterThanOrEqual(config.baseDemand * (1 - config.seasonality) * (1 - config.noise) - 1e-9);
      expect(demand).toBeLessThanOrEqual(config.baseDemand * (1 + config.seasonality) * (1 + config.noise) + 1e-9);
    }
  });

  it("营收 = 需求 × 份额 × 单价 × 交付效率", () => {
    const state = { business: { Share: 0.2, DeliveryEff: 1 } };
    expect(revenueFor(1000, state, 0.5)).toBeCloseTo(100, 5);
    expect(revenueFor(1000, { business: { Share: 0.2, DeliveryEff: 0.5 } }, 0.5)).toBeCloseTo(50, 5);
  });

  it("默认参数存在且为正", () => {
    expect(DEFAULT_MARKET.baseDemand).toBeGreaterThan(0);
    expect(DEFAULT_MARKET.price).toBeGreaterThan(0);
  });
});
