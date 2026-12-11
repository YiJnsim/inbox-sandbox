import { describe, expect, it } from "vitest";

import { DEMO_EVENTS } from "../runs/demo-version";
import { buildEventPlan } from "../runs/event-mix";

const defs = DEMO_EVENTS.map((event) => ({
  id: event.event_def_id,
  type: event.type,
  module: event.module,
  trigger: event.trigger
})) as never[];

describe("S4.4 事件配比：确定性抽样", () => {
  it("5 个事件 / 20%：1 个宏观（危机）+ 4 个内部，且排序稳定", () => {
    const plan = buildEventPlan(defs as never, { enabled: true, eventsPerRun: 5, macroShare: 0.2 })!;
    expect(plan).toHaveLength(5);
    expect(plan).toContain("ev3_crisis");
    expect(plan.filter((id) => id === "ev3_crisis" || id === "ev3_macro")).toHaveLength(1);
    expect(buildEventPlan(defs as never, { enabled: true, eventsPerRun: 5, macroShare: 0.2 })).toEqual(plan);
  });

  it("40%：两个宏观事件都入选", () => {
    const plan = buildEventPlan(defs as never, { enabled: true, eventsPerRun: 5, macroShare: 0.4 })!;
    expect(plan).toContain("ev3_crisis");
    expect(plan).toContain("ev3_macro");
  });

  it("0%：不放宏观事件；关闭配比返回 null", () => {
    const plan = buildEventPlan(defs as never, { enabled: true, eventsPerRun: 5, macroShare: 0 })!;
    expect(plan.some((id) => id === "ev3_crisis" || id === "ev3_macro")).toBe(false);
    expect(plan).toHaveLength(4);

    expect(buildEventPlan(defs as never, { enabled: false, eventsPerRun: 5, macroShare: 0.2 })).toBeNull();
    expect(buildEventPlan(defs as never, null)).toBeNull();
  });

  it("分支事件不进入抽样池", () => {
    const plan = buildEventPlan(defs as never, { enabled: true, eventsPerRun: 8, macroShare: 0.2 })!;
    expect(plan).not.toContain("ev3_price_war");
    expect(plan).not.toContain("ev3_rnd_protest");
  });
});
