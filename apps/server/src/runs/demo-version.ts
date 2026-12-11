export const DEMO_VERSION_ID = "demo-v1";
export const DEMO_RULES_VERSION = "rules-v1";

export interface TimeBand {
  throughMs: number | null;
  score: number;
}

export const DEMO_TIME_BANDS: TimeBand[] = [
  { throughMs: 30_000, score: 1 },
  { throughMs: 120_000, score: 0.7 },
  { throughMs: null, score: 0.3 }
];

export const DEMO_EVENT_ID = "ev_demo_budget";

/**
 * 演示事件（S2.2）。键值为占位键，明确标注待 SME 校准。
 * effects 本轮全为 0 点（契约要求常态选项至少声明一项组织效果），S3.2 再接真实差量。
 */
export const DEMO_EVENT = {
  event_def_id: DEMO_EVENT_ID,
  module: "MKT",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "CMO",
    channel: "email",
    subject: "Q3 投流预算追加申请",
    body:
      "老板：Q3 投流 ROI 从 2.1 掉到 1.6，竞品在核心词段加价。我申请追加 200 万预算集中投放，补齐份额缺口；研发下季度有版本发布，预算会不会被挤占，需要您平衡。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "approve",
      label: "批准追加 200 万",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 2, riskControl: -1 },
      effects: {
        stateDeltas: { "trust.CMO": 2 },
        frictionEffects: { "friction.RND.OPS": 2 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 200 }]
      }
    },
    {
      id: "reject",
      label: "驳回，保住研发预算",
      interaction: "single",
      scoreKey: { resourceJudgment: -1, relationshipSense: -2, riskControl: 1 },
      effects: {
        stateDeltas: { "trust.CMO": -1 },
        frictionEffects: { "friction.RND.OPS": -1 }
      }
    },
    {
      id: "half",
      label: "折半 100 万＋对赌目标",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: 0, riskControl: 1 },
      effects: {
        stateDeltas: { "trust.CMO": 0 },
        frictionEffects: { "friction.RND.OPS": 1 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 100 }]
      }
    }
  ],
  responseWindowSec: 300,
  keySource: "placeholder-pending-sme"
} as const;

/**
 * 演示剧本版本（S2.1）。M5 作者编辑器上线后，由作者发布的版本替代。
 * 配置冻结在版本里：角色、时钟、时间档、双层状态初值。
 */
export const DEMO_VERSION_CONFIG = {
  roles: ["CEO", "CMO", "CFO", "COO", "HRD"],
  enabledModules: ["MKT", "OPS", "RND", "HR"],
  normalRatio: 0.8,
  weights: { MKT: 0.3, OPS: 0.25, RND: 0.25, HR: 0.2 },
  // 组织内容点 → 状态值的换算系数（demo 统一 0.1；信任按契约固定 0.10，S7.2 由 SME 校准其余变量）
  orgPointsToState: { default: 0.1 } as Record<string, number>,
  // 市场参数（占位，待 SME 校准）：基准需求 1000 件/tick，季节波动 ±25%，确定性噪声 ±10%，单价 0.5 万元/件
  market: { baseDemand: 1000, seasonality: 0.25, noise: 0.1, price: 0.5 },
  // 耦合系数（占位，待 SME 校准）：交付效率 = base × (1 − kf·平均摩擦) × (1 + km·运营士气)
  coupling: { base: 1, kf: 1.2, km: 0.3 },
  channelWeights: { key: 2, state: 2, time: 1 },
  clock: { quarters: 4, tickUnit: "week", ticksPerQuarter: 6, tickSeconds: 5 },
  timeBands: DEMO_TIME_BANDS,
  initialState: {
    business: { BudgetPool: 1000, Revenue: 0, Cost: 0, Share: 0.2, DeliveryEff: 1 },
    org: {
      "trust.CMO": 0.5,
      "trust.CTO": 0.5,
      "trust.COO": 0.5,
      "trust.HRD": 0.5,
      "morale.MKT": 0.55,
      "morale.OPS": 0.6,
      "morale.RND": 0.6,
      "friction.RND.OPS": 0.2,
      TechDebt: 0.3,
      mediaRelation: 0.5,
      keyCustomerRelation: 0.5,
      supplierRelation: 0.5,
      complianceClimate: 0.6,
      factionBalance: 0.5,
      retention: 0.6
    }
  }
} as const;