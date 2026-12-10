export const DEMO_VERSION_ID = "demo-v1";
export const DEMO_RULES_VERSION = "rules-v1";

/**
 * 演示剧本版本（S2.1）。M5 作者编辑器上线后，由作者发布的版本替代。
 * 配置冻结在版本里：角色、时钟、双层状态初值。
 */
export const DEMO_VERSION_CONFIG = {
  roles: ["CEO", "CMO", "CFO", "COO", "HRD"],
  enabledModules: ["MKT", "OPS", "RND", "HR"],
  normalRatio: 0.8,
  clock: { quarters: 4, tickUnit: "week", ticksPerQuarter: 13, tickSeconds: 60 },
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
