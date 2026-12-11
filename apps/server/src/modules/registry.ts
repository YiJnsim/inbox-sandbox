import type { RequestHandler } from "express";

export type ModuleId = "MKT" | "OPS" | "RND" | "HR" | "FIN";

export interface ModuleManifest {
  id: ModuleId;
  name: string;
  version: string;
  status: "active" | "locked";
  configSchema: Record<string, unknown>;
  operations: Array<{ id: string; label: string; interaction: string }>;
  stateVars: unknown[];
  normalEvents: string[];
  crisisEvents: string[];
  crossModuleEvents: unknown[];
  reservedInterfaces?: {
    stateVars: string[];
    operations: string[];
    events: string[];
  };
}

const manifest = (id: ModuleId, name: string): ModuleManifest => ({
  id,
  name,
  version: "modules-v1",
  status: "active",
  configSchema: {},
  operations: [],
  stateVars: [],
  normalEvents: [],
  crisisEvents: [],
  crossModuleEvents: []
});

/**
 * 模块注册表（契约 module.schema.json）。
 * FIN 只保留接口元数据，status 固定 locked，不实例化任何状态/操作/事件。
 */
export const MODULE_REGISTRY: ModuleManifest[] = [
  manifest("MKT", "市场"),
  manifest("OPS", "运营"),
  manifest("RND", "研发"),
  manifest("HR", "人力"),
  {
    ...manifest("FIN", "财务"),
    status: "locked",
    reservedInterfaces: {
      stateVars: ["cash", "leverage", "valuation", "stockPrice", "equityCapital"],
      operations: ["issueBond", "issueEquity", "buyback", "dividend"],
      events: ["shortSelling", "acquisition", "earnOut"]
    }
  }
];

export const ACTIVE_MODULE_IDS: string[] = MODULE_REGISTRY.filter((item) => item.status === "active").map(
  (item) => item.id
);
export const DEFAULT_ENABLED_MODULES = [...ACTIVE_MODULE_IDS];

export function isKnownModule(id: string): boolean {
  return MODULE_REGISTRY.some((item) => item.id === id);
}

export type { RequestHandler };