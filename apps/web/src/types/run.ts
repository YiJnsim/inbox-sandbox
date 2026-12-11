export interface RunClockConfig {
  quarters: number;
  tickUnit: "week" | "month";
  ticksPerQuarter: number;
  tickSeconds: number;
}

export interface RunClock {
  quarter: number;
  tick: number;
  elapsedMs: number;
  nextTickAtMs: number | null;
  quarterEndsAtMs: number | null;
}

export interface RunState {
  business: Record<string, number>;
  org: Record<string, number>;
}

export interface RunView {
  runId: string;
  versionId: string;
  roleKey: string;
  status: "active" | "finished";
  clockConfig: RunClockConfig;
  clock: RunClock;
  state: RunState;
}

export const DEMO_VERSION_ID = "demo-v1";

export const ROLES = [
  { key: "CEO", name: "首席执行官 CEO", desc: "总揽全局，在部门博弈中做最终仲裁" },
  { key: "CMO", name: "首席营销官 CMO", desc: "对份额与投放负责，预算争夺的主力" },
  { key: "CFO", name: "首席财务官 CFO", desc: "盯住预算与投入产出，控制经营风险" },
  { key: "COO", name: "首席运营官 COO", desc: "交付、产能与供应链的第一责任人" },
  { key: "HRD", name: "人力资源总监 HRD", desc: "士气、编制与组织风气的守护者" }
] as const;
export interface DeliveryOption {
  id: string;
  label: string;
  interaction: string;
}

export interface Delivery {
  delivery_id: string;
  event_def_id: string;
  deliverySeq: number;
  module: string;
  kind: string;
  type: string;
  narrative: { from: string; channel: string; subject?: string; body: string };
  deliveredAtMs: number;
  deadlineAtMs: number;
  status: "pending" | "answered" | "expired";
  selection: { mode: string };
  options: DeliveryOption[];
}

export interface DecisionReceipt {
  delivery_id: string;
  inputSeq: number;
  acceptedAtMs: number;
  scoredLatencyMs: number;
  keyScore: number;
  timeScore: number;
  newState: RunState;
}
export interface ModuleScore {
  module: string;
  normalizedWeight: number;
  keyScore: number | null;
  stateScore: number | null;
  timeScore: number | null;
  total: number | null;
}

export interface RunReport {
  runId: string;
  status: "provisional" | "final";
  total: number | null;
  modules: ModuleScore[];
}
export interface DecisionRecord {
  delivery_id: string;
  inputSeq: number;
  optionId: string;
  acceptedAtMs: number;
  scoredLatencyMs: number;
  keyScore: number;
  timeScore: number;
}
