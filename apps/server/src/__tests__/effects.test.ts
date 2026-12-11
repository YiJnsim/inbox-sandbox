import { describe, expect, it } from "vitest";

import { applyEffects, BudgetInsufficientError, EffectsInvalidError } from "../runs/effects";
import type { ValidState } from "../runs/state-schema";

function baseState(): ValidState {
  return {
    business: { BudgetPool: 1000, Share: 0.2, "budget.CMO": 300, "budget.RND": 200 },
    org: { "trust.CMO": 0.5, "morale.OPS": 0.6, "friction.RND.OPS": 0.2, TechDebt: 0.3 }
  };
}

describe("S3.2 效果应用（纯函数）", () => {
  it("信任 +2 点 × 0.10 = +0.20", () => {
    const next = applyEffects(baseState(), { stateDeltas: { "trust.CMO": 2 } });
    expect(next.org["trust.CMO"]).toBeCloseTo(0.7, 5);
  });

  it("组织值截断到 [0,1]", () => {
    const state = baseState();
    state.org["trust.CMO"] = 0.95;
    const next = applyEffects(state, { stateDeltas: { "trust.CMO": 2 } });
    expect(next.org["trust.CMO"]).toBe(1);
  });

  it("同一状态键冲突声明被拒绝（同键不同值）", () => {
    expect(() =>
      applyEffects(baseState(), { stateDeltas: { "trust.CMO": 2 }, trustEffects: { "trust.CMO": 1 } })
    ).toThrow(EffectsInvalidError);
  });

  it("同键同值只应用一次", () => {
    const next = applyEffects(baseState(), { stateDeltas: { "trust.CMO": 2 }, trustEffects: { "trust.CMO": 2 } });
    expect(next.org["trust.CMO"]).toBeCloseTo(0.7, 5);
  });

  it("预算花费：可用预算减少", () => {
    const next = applyEffects(baseState(), { budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 200 }] });
    expect(next.business.BudgetPool).toBe(800);
  });

  it("预算不足：整笔拒绝，原状态不变", () => {
    const state = baseState();
    state.business.BudgetPool = 50;
    expect(() =>
      applyEffects(state, { budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 200 }] })
    ).toThrow(BudgetInsufficientError);
    expect(state.business.BudgetPool).toBe(50);
  });

  it("部门转拨：公司预算不变，两端增减正确", () => {
    const next = applyEffects(baseState(), {
      budgetEffects: [{ kind: "transfer", fromDepartment: "CMO", toDepartment: "RND", amount: 100 }]
    });
    expect(next.business["budget.CMO"]).toBe(200);
    expect(next.business["budget.RND"]).toBe(300);
    expect(next.business.BudgetPool).toBe(1000);
  });

  it("花费未分配预算不得低于部门余额之和（不得透支）", () => {
    const state = baseState();
    state.business["budget.CMO"] = 900;
    expect(() =>
      applyEffects(state, { budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 200 }] })
    ).toThrow(BudgetInsufficientError);
  });

  it("业务差量：份额加 0.1 且不越界", () => {
    const next = applyEffects(baseState(), { stateDeltas: { Share: 0.1 } });
    expect(next.business.Share).toBeCloseTo(0.3, 5);
  });
});