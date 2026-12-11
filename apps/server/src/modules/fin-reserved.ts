/**
 * FIN 预留接口（契约 module.schema.json FIN 分支）。
 * 只保留元数据与挂载点，不实例化任何状态、操作或事件。
 */
export const FIN_STATE_VARS = ["cash", "leverage", "valuation", "stockPrice", "equityCapital"] as const;
export const FIN_OPERATIONS = ["issueBond", "issueEquity", "buyback", "dividend"] as const;
export const FIN_EVENTS = ["shortSelling", "acquisition", "earnOut"] as const;

export const FIN_RESERVED_INTERFACES: { stateVars: string[]; operations: string[]; events: string[] } = {
  stateVars: [...FIN_STATE_VARS],
  operations: [...FIN_OPERATIONS],
  events: [...FIN_EVENTS]
};

/** 挂载点守卫：FIN 永远不可启用、不可被事件引用。 */
export function isFinModule(id: string): boolean {
  return id === "FIN";
}

export function assertFinNotInstantiated(moduleIds: string[]): string[] {
  return moduleIds.filter((id) => isFinModule(id));
}