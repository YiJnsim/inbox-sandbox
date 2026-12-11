import { describe, expect, it } from "vitest";

import { deliveryEffFor } from "../runs/coupling";

const coupling = { base: 1, kf: 1.2, km: 0.3 };

function state(friction: number, moraleOps = 0.6) {
  return {
    business: {},
    org: { "friction.RND.OPS": friction, "friction.MKT.OPS": friction, "morale.OPS": moraleOps }
  };
}

describe("S3.5 耦合方程（纯函数）", () => {
  it("初始：摩擦 0.2、士气 0.6 → 约 0.897", () => {
    expect(deliveryEffFor(state(0.2), coupling)).toBeCloseTo(0.8968, 4);
  });

  it("摩擦升高 → 交付效率下降", () => {
    const low = deliveryEffFor(state(0.2), coupling);
    const high = deliveryEffFor(state(0.5), coupling);
    expect(high).toBeLessThan(low);
  });

  it("士气升高 → 交付效率上升", () => {
    const low = deliveryEffFor(state(0.2, 0.4), coupling);
    const high = deliveryEffFor(state(0.2, 0.9), coupling);
    expect(high).toBeGreaterThan(low);
  });

  it("极端摩擦截断到 0，极端组合截断到 1", () => {
    expect(deliveryEffFor(state(1), coupling)).toBe(0);
    expect(deliveryEffFor(state(0, 1), { base: 2, kf: 1, km: 1 })).toBe(1);
  });
});
