export interface InboxOption {
  id: string;
  label: string;
  hint?: string;
}

export interface InboxEmail {
  id: string;
  from: string;
  role: string;
  subject: string;
  preview: string;
  time: string;
  body: string[];
  options: InboxOption[];
}

/**
 * S1.1 / S1.2 专用假数据：验证三栏布局、阅读交互与单选。
 * 内容为原创通用商务情境，S2 起改为真实数据并计分。
 */
export const mockEmails: InboxEmail[] = [
  {
    id: "mkt-budget",
    from: "陈默",
    role: "首席营销官 CMO",
    subject: "Q3 投流预算追加申请",
    preview: "Q3 投流 ROI 下滑，申请追加 200 万补充预算冲量。",
    time: "今天 09:12",
    body: [
      "老板：",
      "Q3 的投流 ROI 从上季度的 2.1 掉到了 1.6，竞品在 618 前后加大了对我们核心词段的竞价。按现在的节奏，Q3 的份额目标差 1.8 个百分点。",
      "我申请追加 200 万投流预算，集中在 8 月中旬到 9 月初投放，目标是补齐份额缺口。如果不追加，Q3 的营收目标大概率完不成。",
      "研发那边下季度有版本发布计划，预算会不会被挤占，需要您来平衡。",
      "陈默"
    ],
    options: [
      { id: "approve", label: "批准追加 200 万", hint: "全力冲份额，研发预算被挤压" },
      { id: "reject", label: "驳回，保住研发预算", hint: "接受 Q3 份额缺口" },
      { id: "half", label: "折半 100 万＋对赌目标", hint: "给资源，但要 CMO 背目标" }
    ]
  },
  {
    id: "ops-delay",
    from: "林晓",
    role: "供应链总监",
    subject: "核心供应商交期推迟两周",
    preview: "华东主供应商因产线检修，交期推迟两周，产线下周可能断料。",
    time: "今天 08:40",
    body: [
      "老板：",
      "华东主供应商昨晚通知，产线临时检修，原定下周到货的 12 万件物料要推迟两周。按当前库存，产线下周三就会断料。",
      "我这边有两个方案：一是接受推迟，调整排产，预计影响 8 月交付 15%；二是启用备用供应商，价格高 12%，且需要质量部重新验厂。",
      "销售那边已经接了大客户的急单，交付一旦出问题，客户关系会受影响。今天下班前需要您拍板。",
      "林晓"
    ],
    options: [
      { id: "accept", label: "接受推迟，调整排产", hint: "成本不变，交付受影响" },
      { id: "backup", label: "启用备用供应商", hint: "成本 +12%，交付保住" },
      { id: "both", label: "两边都保，先压销售交期", hint: "客户关系承压，内部摩擦上升" }
    ]
  },
  {
    id: "rnd-conflict",
    from: "周航",
    role: "研发负责人",
    subject: "上线延期，责任在谁？",
    preview: "版本延期三天，运营说是研发的锅，研发说是配置错误，群里已经吵起来了。",
    time: "昨天 19:26",
    body: [
      "老板：",
      "版本延期三天，运营在群里说是研发提测太晚，研发这边认为是运营改了配置没同步。两边各说各的，项目群已经吵起来了。",
      "客观情况：提测时间确实比计划晚了一天，但运营的配置变更也没有走变更单。现在互相甩锅，后面两个版本的合作氛围已经很紧张。",
      "需要您在群里表个态，定个调子。",
      "周航"
    ],
    options: [
      { id: "protect", label: "护短研发", hint: "研发信任上升，运营士气下降" },
      { id: "even", label: "各打五十大板", hint: "短期平息，双方都不满意" },
      { id: "punish", label: "严惩运营", hint: "立规矩，摩擦上升" }
    ]
  }
];
