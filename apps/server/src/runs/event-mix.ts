import type { EventDef } from "@prisma/client";

import { DEFAULT_EVENT_MIX } from "./demo-version";
import { hashUnit } from "./market";

export interface EventMix {
  enabled: boolean;
  eventsPerRun: number;
  macroShare: number;
}

export interface MixDeviation {
  reason: "coverage_priority" | "macro_pool_short";
  coverage: number;
  macroWanted: number;
  macroSelected: number;
  total: number;
  eventsPerRun: number;
}

export interface EventPlan {
  ids: string[];
  deviation: MixDeviation | null;
}

const MIXED_TYPES = new Set(["crisis", "macro"]);

function triggerOf(eventDef: EventDef): { kind?: string; delay_sec?: number } | null {
  return eventDef.trigger as { kind?: string; delay_sec?: number } | null;
}

function isBranchOnly(eventDef: EventDef): boolean {
  return triggerOf(eventDef)?.kind === "followUpOnly";
}

/**
 * 配比计划（种子驱动，确定性）：
 * 1) 覆盖优先：每个启用模块至少保留 1 个可作答常态事件（normal/decision）；
 * 2) 宏观/危机名额 = round(每局事件数 × 占比)，从宏观池按种子排序取；
 * 3) 剩余名额用内部事件补足；
 * 4) 覆盖与配比冲突时保覆盖，并在 deviation 记录偏离。
 * FYI/通知（kind != decision）不计入名额，也不进计划。
 */
export function buildEventPlan(
  eventDefs: EventDef[],
  mix: EventMix | null | undefined,
  enabledModules: string[],
  seed: string
): EventPlan | null {
  if (!mix || !mix.enabled) return null;

  const enabled = new Set(enabledModules);
  const eligible = eventDefs.filter(
    (eventDef) => eventDef.kind === "decision" && enabled.has(eventDef.module) && !isBranchOnly(eventDef)
  );

  const order = (eventDef: EventDef) => hashUnit(seed, `mix:${eventDef.id}`);
  const macros = eligible
    .filter((eventDef) => MIXED_TYPES.has(eventDef.type))
    .sort((a, b) => {
      // 危机优先于宏观：20% 名额先保黑天鹅，再按种子排宏观
      const crisisDelta = Number(b.type === "crisis") - Number(a.type === "crisis");
      return crisisDelta !== 0 ? crisisDelta : order(a) - order(b);
    });
  const normals = eligible.filter((eventDef) => eventDef.type === "normal").sort((a, b) => order(a) - order(b));

  // 覆盖：每个启用模块取一个最早可用的常态事件
  const coverage: EventDef[] = [];
  const covered = new Set<string>();
  for (const eventDef of [...normals].sort((a, b) => {
    // 覆盖优先用剧本内 start 事件，其次才是 deck 库事件
    const rank = (eventDef: EventDef) => (triggerOf(eventDef)?.kind === "start" ? 0 : 1);
    return rank(a) - rank(b) || (triggerOf(a)?.delay_sec ?? 0) - (triggerOf(b)?.delay_sec ?? 0) || a.id.localeCompare(b.id);
  })) {
    if (covered.has(eventDef.module)) continue;
    covered.add(eventDef.module);
    coverage.push(eventDef);
  }

  const total = Math.max(1, Math.floor(mix.eventsPerRun));
  const share = Math.min(1, Math.max(0, mix.macroShare));
  const macroWanted = Math.round(total * share);
  const macroSelected = Math.min(macroWanted, macros.length);

  const selected = new Map<string, EventDef>();
  for (const eventDef of coverage) selected.set(eventDef.id, eventDef);
  for (const eventDef of macros.slice(0, macroSelected)) selected.set(eventDef.id, eventDef);

  const targetTotal = Math.max(total, selected.size);
  for (const eventDef of normals) {
    if (selected.size >= targetTotal) break;
    selected.set(eventDef.id, eventDef);
  }

  const deviation: MixDeviation | null =
    selected.size > total || macroSelected < macroWanted
      ? {
          reason: selected.size > total ? "coverage_priority" : "macro_pool_short",
          coverage: coverage.length,
          macroWanted,
          macroSelected,
          total: selected.size,
          eventsPerRun: total
        }
      : null;

  return { ids: [...selected.keys()], deviation };
}

export function normalizeEventMix(input: unknown): EventMix {
  const value = (input ?? {}) as Partial<EventMix>;
  return {
    enabled: value.enabled !== false,
    eventsPerRun: Math.min(10, Math.max(1, Math.floor(value.eventsPerRun ?? DEFAULT_EVENT_MIX.eventsPerRun))),
    macroShare: Math.min(1, Math.max(0, value.macroShare ?? DEFAULT_EVENT_MIX.macroShare))
  };
}