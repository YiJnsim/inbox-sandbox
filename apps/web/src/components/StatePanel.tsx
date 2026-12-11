import type { RunState } from "../types/run";

const DEPT_LABELS: Record<string, string> = {
  CMO: "CMO",
  CTO: "CTO",
  COO: "COO",
  HRD: "HRD",
  MKT: "市场",
  OPS: "运营",
  RND: "研发"
};

const BUSINESS_ROWS: Array<{ key: string; label: string; digits: number }> = [
  { key: "BudgetPool", label: "可用预算（万）", digits: 0 },
  { key: "Share", label: "市场份额", digits: 2 },
  { key: "DeliveryEff", label: "交付效率", digits: 2 },
  { key: "Revenue", label: "本季营收（万）", digits: 1 },
  { key: "Cost", label: "成本（万）", digits: 0 },
  { key: "Sentiment", label: "舆情", digits: 2 }
];

const ORG_SPECIAL: Record<string, string> = {
  TechDebt: "技术债",
  mediaRelation: "媒体关系",
  keyCustomerRelation: "大客户关系",
  supplierRelation: "供应商关系",
  complianceClimate: "合规风气",
  factionBalance: "派系平衡",
  retention: "核心人才留存"
};

export function orgLabel(key: string, labels: Record<string, string> = {}): string {
  const name = (code: string) => labels[code] ?? DEPT_LABELS[code] ?? code;
  const parts = key.split(".");
  if (parts[0] === "trust" && parts[1]) return `对 ${name(parts[1])} 的信任`;
  if (parts[0] === "morale" && parts[1]) return `${name(parts[1])}士气`;
  if (parts[0] === "friction" && parts[1] && parts[2]) {
    return `${name(parts[1])} ↔ ${name(parts[2])} 摩擦`;
  }
  return ORG_SPECIAL[key] ?? key;
}

interface OrgGroup {
  title: string;
  hint: string;
  keys: string[];
}

function groupOrgKeys(org: Record<string, number>): OrgGroup[] {
  const keys = Object.keys(org).sort();
  return [
    { title: "信任", hint: "部门信任度", keys: keys.filter((key) => key.startsWith("trust.")) },
    { title: "士气", hint: "部门士气", keys: keys.filter((key) => key.startsWith("morale.")) },
    { title: "协作摩擦", hint: "跨部门摩擦系数", keys: keys.filter((key) => key.startsWith("friction.")) },
    {
      title: "关系与风气",
      hint: "对外关系、组织风气与人才",
      keys: keys.filter((key) => !/^(trust|morale|friction)\./.test(key))
    }
  ].filter((group) => group.keys.length > 0);
}

function bar(value: number): string {
  return `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`;
}

export default function StatePanel({ state, labels }: { state: RunState; labels?: Record<string, string> }) {
  const groups = groupOrgKeys(state.org);

  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <section className="rounded-2xl border border-slate-800 p-6" aria-label="业务状态">
        <h2 className="text-sm font-medium text-slate-300">业务状态</h2>
        <dl className="mt-4 space-y-2">
          {BUSINESS_ROWS.filter((row) => row.key in state.business).map((row) => (
            <div className="flex items-center justify-between" key={row.key}>
              <dt className="text-xs text-slate-500">{row.label}</dt>
              <dd className="text-sm text-slate-100 tabular-nums">{state.business[row.key]!.toFixed(row.digits)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl border border-slate-800 p-6" aria-label="组织状态">
        <h2 className="text-sm font-medium text-slate-300">
          组织状态 <span className="ml-1 text-xs font-normal text-slate-500">取值 0–1</span>
        </h2>

        <div className="mt-4 space-y-4">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">
                {group.title}
                <span className="ml-2 normal-case tracking-normal text-slate-600">{group.hint}</span>
              </p>
              <div className="mt-2 space-y-2">
                {group.keys.map((key) => {
                  const value = state.org[key] ?? 0;
                  return (
                    <div key={key}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-xs text-slate-400">{orgLabel(key, labels)}</span>
                        <span className="text-xs tabular-nums text-slate-200">{value.toFixed(2)}</span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full rounded-full bg-sky-500/70" style={{ width: bar(value) }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}