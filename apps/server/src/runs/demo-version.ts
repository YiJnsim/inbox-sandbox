export const DEMO_VERSION_ID = "demo-v4";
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

export const DEMO_EVENT_ID = "ev4_budget";
export const DEMO_EVENT_IDS = [
  "ev4_budget",
  "ev4_supplier",
  "ev4_blame",
  "ev4_rnd_protest",
  "ev4_price_war",
  "ev4_crisis",
  "ev4_hr_freeze",
  "ev4_macro",
  "ev4_sales_exodus",
  "ev4_supplier_switch"
];

/** 默认事件配比：每局 5 个事件，其中 20% 为宏观/危机。 */
export const DEFAULT_EVENT_MIX = { enabled: true, eventsPerRun: 5, macroShare: 0.2 };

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
      },
      followUpTriggers: [
        { event_def_id: "ev4_rnd_protest", delay_sec: 20 },
        { event_def_id: "ev4_price_war", delay_sec: 40 }
      ]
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
  trigger: { kind: "start", delay_sec: 0 },
  keySource: "placeholder-pending-sme"
} as const;

/** 第二条：15 秒后到达（OPS 供应商延期）。键值与效果均为占位，待 SME 校准。 */
export const DEMO_EVENT_SUPPLIER = {
  event_def_id: "ev4_supplier",
  module: "OPS",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "COO",
    channel: "email",
    subject: "核心供应商交期推迟两周",
    body:
      "老板：华东主供应商产线临时检修，原定下周到货的 12 万件物料要推迟两周，产线下周三就会断料。方案一：接受推迟、调整排产，8 月交付受影响约 15%；方案二：启用备用供应商，价格高 12%，需重新验厂。销售已接大客户急单，今天下班前需要拍板。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "accept",
      label: "接受推迟，调整排产",
      interaction: "single",
      scoreKey: { resourceJudgment: 0, relationshipSense: 1, riskControl: -1 },
      effects: { stateDeltas: { "trust.COO": -1 } }
    },
    {
      id: "backup",
      label: "启用备用供应商",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 0, riskControl: 2 },
      effects: {
        stateDeltas: { "trust.COO": 2 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 120 }]
      }
    },
    {
      id: "both",
      label: "两边都保，先压销售交期",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: -1, riskControl: 1 },
      effects: {
        stateDeltas: { "trust.COO": 0, "morale.OPS": -1 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 60 }]
      }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "start", delay_sec: 15 },
  keySource: "placeholder-pending-sme"
} as const;

/** 第三条：30 秒后到达（RND 跨部门甩锅）。键值与效果均为占位，待 SME 校准。 */
export const DEMO_EVENT_BLAME = {
  event_def_id: "ev4_blame",
  module: "RND",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "CTO",
    channel: "im",
    subject: "上线延期，责任在谁？",
    body:
      "老板：版本延期三天，运营在群里说是研发提测太晚，研发认为是运营改配置没同步，两边已经吵起来了。客观情况是提测晚了一天、配置变更也没走单。需要您在群里表个态。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "protect",
      label: "护短研发",
      interaction: "single",
      scoreKey: { resourceJudgment: -1, relationshipSense: 2, riskControl: 0 },
      effects: {
        stateDeltas: { "trust.CTO": 2, "morale.OPS": -1 },
        frictionEffects: { "friction.RND.OPS": 1 }
      }
    },
    {
      id: "even",
      label: "各打五十大板",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: 0, riskControl: 1 },
      effects: {
        stateDeltas: { "trust.CTO": -1, "trust.COO": -1 },
        frictionEffects: { "friction.RND.OPS": -2 }
      }
    },
    {
      id: "punish",
      label: "严惩运营",
      interaction: "single",
      scoreKey: { resourceJudgment: 0, relationshipSense: -2, riskControl: 2 },
      effects: {
        stateDeltas: { "trust.CTO": 1, "morale.OPS": -2, complianceClimate: 1 },
        frictionEffects: { "friction.RND.OPS": 1 }
      }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "start", delay_sec: 30 },
  keySource: "placeholder-pending-sme"
} as const;

/** 分支后续：批准预算后 20 秒（RND 抗议）。 */
export const DEMO_EVENT_RND_PROTEST = {
  event_def_id: "ev4_rnd_protest",
  module: "RND",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "CTO",
    channel: "email",
    subject: "研发预算被挤占，团队有情绪",
    body:
      "老板：听说营销追加了 200 万投流，研发下季度的版本预算被砍了一半。团队觉得公司只认短期投放，两个核心工程师已经在看机会。我需要在今天内给团队一个说法。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "compensate",
      label: "从备用金补研发 50 万",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 2, riskControl: 0 },
      effects: {
        stateDeltas: { "trust.CTO": 2 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 50 }]
      }
    },
    {
      id: "hold",
      label: "坚持预算不变，讲清取舍",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: -1, riskControl: 1 },
      effects: { stateDeltas: { "trust.CTO": -2, "morale.RND": -1 } }
    },
    {
      id: "promise",
      label: "承诺下季度补回",
      interaction: "single",
      scoreKey: { resourceJudgment: 0, relationshipSense: 1, riskControl: -1 },
      effects: { stateDeltas: { "trust.CTO": 1, TechDebt: 1 } }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "followUpOnly" },
  keySource: "placeholder-pending-sme"
} as const;

/** 分支后续：批准预算后 40 秒（竞品降价）。 */
export const DEMO_EVENT_PRICE_WAR = {
  event_def_id: "ev4_price_war",
  module: "MKT",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "CMO",
    channel: "email",
    subject: "竞品突然降价 10%",
    body:
      "老板：华东竞品今早全线降价 10%，正好卡在我们追加投放的窗口。跟价会伤毛利，不跟可能丢份额，销售已经在问政策。需要您定调。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "follow",
      label: "跟价 10%",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 0, riskControl: -1 },
      effects: { stateDeltas: { "trust.CMO": 1, Share: 0.03 } }
    },
    {
      id: "hold",
      label: "守价，保毛利",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: 1, riskControl: 0 },
      effects: { stateDeltas: { "trust.CMO": -1, Share: -0.02 } }
    },
    {
      id: "differentiate",
      label: "不跟价，加码差异化卖点",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 0, riskControl: 1 },
      effects: { stateDeltas: { ProductStrength: 0.05 }, budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 40 }] }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "followUpOnly" },
  keySource: "placeholder-pending-sme"
} as const;

/** 危机事件：45 秒弹窗（20% 通道的样本，配比抽样在 S4.4）。 */
export const DEMO_EVENT_CRISIS = {
  event_def_id: "ev4_crisis",
  module: "MKT",
  kind: "decision",
  type: "crisis",
  narrative: {
    from: "CMO",
    channel: "popup",
    subject: "突发：供应商违规原料被媒体曝光",
    body:
      "老板：财经媒体今早发出调查报道，指我们华东供应商使用违规原料，话题已冲上热搜。公关部建议立即回应，销售在问要不要停售相关产品，供应商那边电话已经打爆。需要您现在定调。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "recall",
      label: "立即公开召回并道歉",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 2, riskControl: 2 },
      effects: {
        stateDeltas: { "mediaRelation": 2, Sentiment: 0.1 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 80 }]
      }
    },
    {
      id: "silent",
      label: "低调处理，先压热度",
      interaction: "single",
      scoreKey: { resourceJudgment: 0, relationshipSense: -1, riskControl: -2 },
      effects: {
        stateDeltas: { "mediaRelation": -2, Sentiment: -0.15 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 20 }]
      }
    },
    {
      id: "blame",
      label: "把责任推给供应商",
      interaction: "single",
      scoreKey: { resourceJudgment: -1, relationshipSense: -2, riskControl: 0 },
      effects: {
        stateDeltas: { "supplierRelation": -2, "mediaRelation": -1, Sentiment: -0.1 }
      }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "quarterCrisis" },
  keySource: "placeholder-pending-sme"
} as const;

/** 事件库补充：内部事件（HR），仅参与配比抽样。 */
export const DEMO_EVENT_HR_FREEZE = {
  event_def_id: "ev4_hr_freeze",
  module: "HR",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "CHRO",
    channel: "email",
    subject: "关键岗位招聘被冻结",
    body:
      "老板：财务把招聘名额冻结了，研发和销售各有两个关键岗位空着。业务负责人在催人，HR 担心再拖会丢候选人。需要您定一下优先级。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "unfreeze_rnd",
      label: "优先解冻研发岗位",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: 1, riskControl: 0 },
      effects: { stateDeltas: { "trust.CTO": 1, "morale.RND": 1 } }
    },
    {
      id: "unfreeze_sales",
      label: "优先解冻销售岗位",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 1, riskControl: 0 },
      effects: { stateDeltas: { "trust.CMO": 1, "morale.MKT": 1 } }
    },
    {
      id: "keep_frozen",
      label: "继续冻结，先保利润",
      interaction: "single",
      scoreKey: { resourceJudgment: 0, relationshipSense: -1, riskControl: 1 },
      effects: { stateDeltas: { "trust.HRD": -1, "morale.HR": -1 } }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "deck" },
  keySource: "placeholder-pending-sme"
} as const;

/** 事件库补充：宏观事件，仅参与配比抽样。 */
export const DEMO_EVENT_MACRO = {
  event_def_id: "ev4_macro",
  module: "MKT",
  kind: "decision",
  type: "macro",
  narrative: {
    from: "CMO",
    channel: "email",
    subject: "宏观：原材料价格跳涨 12%",
    body:
      "老板：上游原材料一周涨了 12%，同行已经开始调价。我们的年度报价还没到期，是否提前调整、要不要囤货，需要您拍板。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "raise_price",
      label: "提前涨价 8%",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: 0, riskControl: 0 },
      effects: { stateDeltas: { Share: -0.02, Sentiment: 0.05 } }
    },
    {
      id: "stock_up",
      label: "囤三个月库存",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 0, riskControl: 1 },
      effects: { budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 60 }] }
    },
    {
      id: "absorb",
      label: "自己消化，不涨价",
      interaction: "single",
      scoreKey: { resourceJudgment: 0, relationshipSense: 1, riskControl: -1 },
      effects: { stateDeltas: { "trust.CMO": 1, Sentiment: -0.05 } }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "deck" },
  keySource: "placeholder-pending-sme"
} as const;

/** 事件库补充：内部事件 2（仅参与配比抽样）。 */
export const DEMO_EVENT_SALES_EXODUS = {
  event_def_id: "ev4_sales_exodus",
  module: "HR",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "CHRO",
    channel: "email",
    subject: "销售团队三人同时提离职",
    body: "老板：华东销售三位骨干同一周提了离职，听说被竞品整组挖走。客户交接还没做完，需要您决定留人方案。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "retain_package",
      label: "加薪留人（预算 40 万）",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 2, riskControl: 0 },
      effects: {
        stateDeltas: { "morale.MKT": 1, retention: 1 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 40 }]
      }
    },
    {
      id: "let_go",
      label: "放行，加速交接",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: -1, riskControl: 1 },
      effects: { stateDeltas: { "morale.MKT": -1, "trust.CMO": -1 } }
    },
    {
      id: "counter_offer",
      label: "只留一人，其余放行",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: 0, riskControl: 0 },
      effects: { stateDeltas: { retention: 1, "trust.CMO": -1 } }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "deck" },
  keySource: "placeholder-pending-sme"
} as const;

/** 事件库补充：内部事件 3（仅参与配比抽样）。 */
export const DEMO_EVENT_SUPPLIER_SWITCH = {
  event_def_id: "ev4_supplier_switch",
  module: "OPS",
  kind: "decision",
  type: "normal",
  narrative: {
    from: "COO",
    channel: "email",
    subject: "备用供应商要求涨价 6%",
    body: "老板：主供应商交期不稳，备用供应商愿意接单但要求涨价 6%。是否切换，需要您权衡成本与交付。"
  },
  selection: { mode: "one" },
  options: [
    {
      id: "switch",
      label: "切换备用供应商",
      interaction: "single",
      scoreKey: { resourceJudgment: 1, relationshipSense: 0, riskControl: 1 },
      effects: { stateDeltas: { DeliveryEff: 0.05, supplierRelation: 1 } }
    },
    {
      id: "stay",
      label: "维持原供应商",
      interaction: "single",
      scoreKey: { resourceJudgment: 0, relationshipSense: 1, riskControl: 0 },
      effects: { stateDeltas: { supplierRelation: 1 } }
    },
    {
      id: "split",
      label: "双源并行，各占一半",
      interaction: "single",
      scoreKey: { resourceJudgment: 2, relationshipSense: 0, riskControl: 1 },
      effects: {
        stateDeltas: { DeliveryEff: 0.03 },
        budgetEffects: [{ kind: "spend", fromDepartment: null, amount: 30 }]
      }
    }
  ],
  responseWindowSec: 300,
  trigger: { kind: "deck" },
  keySource: "placeholder-pending-sme"
} as const;

export const DEMO_EVENTS = [
  DEMO_EVENT,
  DEMO_EVENT_SUPPLIER,
  DEMO_EVENT_BLAME,
  DEMO_EVENT_RND_PROTEST,
  DEMO_EVENT_PRICE_WAR,
  DEMO_EVENT_CRISIS,
  DEMO_EVENT_HR_FREEZE,
  DEMO_EVENT_MACRO,
  DEMO_EVENT_SALES_EXODUS,
  DEMO_EVENT_SUPPLIER_SWITCH
] as const;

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
  // 每季危机概率（占位，待 SME 校准）；演示设为 1 便于验收
  crisisProbability: 1,
  channelWeights: { key: 2, state: 2, time: 1 },
  clock: { quarters: 4, tickUnit: "week", ticksPerQuarter: 6, tickSeconds: 5 },
  timeBands: DEMO_TIME_BANDS,
  initialState: {
    business: { BudgetPool: 1000, Revenue: 0, Cost: 0, Share: 0.2, DeliveryEff: 1, Sentiment: 0.5 },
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