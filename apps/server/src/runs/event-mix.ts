import type { EventDef } from "@prisma/client";

import { DEFAULT_EVENT_MIX } from "./demo-version";

export interface EventMix {
  enabled: boolean;
  eventsPerRun: number;
  macroShare: number;
}

const MIXED_TYPES = new Set(["crisis", "macro"]);

function delayOf(eventDef: EventDef): number {
  const trigger = eventDef.trigger as { kind?: string; delay_sec?: number } | null;
  return Math.max(0, trigger?.delay_sec ?? 0) * 1000;
}

function isBranchOnly(eventDef: EventDef): boolean {
  const trigger = eventDef.trigger as { kind?: string } | null;
  return trigger?.kind === "followUpOnly";
}

/**
 * 按配比生成事件计划（确定性：按计划时刻、再按 id 排序）：
 * - 宏观/危机事件取 round(每局事件数 × 占比)；
 * - 其余为内部事件；
 * - 库不足时按实际数量取，不重复、不伪造。
 * 返回 null 表示不分层（所有 start 事件照常投递）。
 */
export function buildEventPlan(eventDefs: EventDef[], mix: EventMix | null | undefined): string[] | null {
  if (!mix || !mix.enabled) return null;

  const pool = eventDefs.filter((eventDef) => !isBranchOnly(eventDef));
  const macros = pool
    .filter((eventDef) => MIXED_TYPES.has(eventDef.type))
    .sort((a, b) => delayOf(a) - delayOf(b) || a.id.localeCompare(b.id));
  const normals = pool
    .filter((eventDef) => eventDef.type === "normal")
    .sort((a, b) => delayOf(a) - delayOf(b) || a.id.localeCompare(b.id));

  const total = Math.max(1, Math.floor(mix.eventsPerRun));
  const share = Math.min(1, Math.max(0, mix.macroShare));
  const macroWanted = Math.min(Math.round(total * share), macros.length);
  const normalWanted = Math.min(total - macroWanted, normals.length);

  const selected = [...macros.slice(0, macroWanted), ...normals.slice(0, normalWanted)];

  // 库不足时按实际数量取：不跨类型补足，保证宏观占比不被抬高

  return selected.map((eventDef) => eventDef.id);
}

export function normalizeEventMix(input: unknown): EventMix {
  const value = (input ?? {}) as Partial<EventMix>;
  return {
    enabled: value.enabled !== false,
    eventsPerRun: Math.min(10, Math.max(1, Math.floor(value.eventsPerRun ?? DEFAULT_EVENT_MIX.eventsPerRun))),
    macroShare: Math.min(1, Math.max(0, value.macroShare ?? DEFAULT_EVENT_MIX.macroShare))
  };
}