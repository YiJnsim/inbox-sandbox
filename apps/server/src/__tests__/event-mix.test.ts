import { describe, expect, it } from "vitest";

import { DEMO_EVENTS } from "../runs/demo-version";
import { buildEventPlan } from "../runs/event-mix";

const defs = DEMO_EVENTS.map((event) => ({
  id: event.event_def_id,
  kind: event.kind,
  type: event.type,
  module: event.module,
  trigger: event.trigger
})) as never[];

const ALL = ["MKT", "OPS", "RND", "HR"];
const MIX = (eventsPerRun: number, macroShare: number) => ({ enabled: true, eventsPerRun, macroShare });

describe("S4.4 事件配比：覆盖优先、FYI 不计名额、种子驱动", () => {
  it("默认 5 封 / 20%：1 个宏观 + 四个模块各 1 个常态覆盖", () => {
    const plan = buildEventPlan(defs as never, MIX(5, 0.2), ALL, "seed-a")!;
    expect(plan.ids).toHaveLength(5);
    expect(plan.ids).toContain("ev4_crisis");
    expect(plan.ids.filter((id) => id === "ev4_crisis" || id === "ev4_macro")).toHaveLength(1);
    expect(plan.deviation).toBeNull();
  });

  it("覆盖优先：每局 1 封、占比 50% 时仍保 4 个模块覆盖并记录偏离", () => {
    const plan = buildEventPlan(defs as never, MIX(1, 0.5), ALL, "seed-a")!;
    expect(plan.ids.length).toBeGreaterThanOrEqual(4);
    expect(plan.deviation?.reason).toBe("coverage_priority");
  });

  it("FYI/通知不计入决策名额", () => {
    const withFyi = [
      ...defs,
      { id: "fyi_1", kind: "fyi", type: "normal", module: "MKT", trigger: { kind: "start", delay_sec: 5 } }
    ] as never[];
    const plan = buildEventPlan(withFyi as never, MIX(3, 0), ALL, "seed-b")!;
    expect(plan.ids).not.toContain("fyi_1");
  });

  it("停用模块不占计划名额", () => {
    const plan = buildEventPlan(defs as never, MIX(5, 0.2), ["OPS", "RND"], "seed-a")!;
    expect(plan.ids.every((id) => !["ev4_budget", "ev4_crisis", "ev4_macro", "ev4_hr_freeze"].includes(id))).toBe(true);
  });

  it("种子驱动：同种子同计划，不同种子可产生不同组合", () => {
    const a1 = buildEventPlan(defs as never, MIX(3, 0), ALL, "seed-x")!;
    const a2 = buildEventPlan(defs as never, MIX(3, 0), ALL, "seed-x")!;
    expect(a1).toEqual(a2);

    const variants = new Set(
      ["s1", "s2", "s3", "s4", "s5"].map((seed) => JSON.stringify(buildEventPlan(defs as never, MIX(5, 0), ALL, seed)!.ids))
    );
    expect(variants.size).toBeGreaterThan(1);
  });

  it("关闭配比返回 null", () => {
    expect(buildEventPlan(defs as never, { enabled: false, eventsPerRun: 5, macroShare: 0.2 }, ALL, "s")).toBeNull();
    expect(buildEventPlan(defs as never, null, ALL, "s")).toBeNull();
  });
});