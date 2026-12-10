import { useState } from "react";

import type { InboxEmail } from "../data/mockInbox";
import MultiSelect from "./MultiSelect";
import Slider from "./Slider";

const EXTRA_OPTIONS = [
  { id: "bet", label: "加对赌目标", hint: "未达成则扣减下一季预算" },
  { id: "split", label: "分两期投放", hint: "8 月一半、9 月一半" },
  { id: "review", label: "联合研发评审", hint: "研发参与预算评审" }
];

export default function DecisionAssistant({ email }: { email: InboxEmail }) {
  const [budget, setBudget] = useState(100);
  const [extras, setExtras] = useState<string[]>([]);

  const extraLabels = EXTRA_OPTIONS.filter((option) => extras.includes(option.id)).map((option) => option.label);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">当前邮件</p>
        <p className="mt-1 text-slate-200">{email.subject}</p>
        <p className="text-xs text-slate-500">
          {email.from} · {email.role}
        </p>
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">待决策选项（只读展示）</p>
        <ul className="mt-2 space-y-2">
          {email.options.map((option) => (
            <li key={option.id} className="rounded-lg border border-slate-800 px-3 py-2">
              <span className="text-slate-200">{option.label}</span>
              {option.hint ? <span className="mt-0.5 block text-xs text-slate-500">{option.hint}</span> : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl border border-slate-800 p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">复合决策演示（S1.4）</p>

        <div className="mt-4">
          <Slider
            label="追加预算额度"
            min={0}
            max={200}
            step={10}
            unit="万"
            value={budget}
            onChange={setBudget}
            hint="拖动或按方向键调整，右侧数值实时变化。"
          />
        </div>

        <div className="mt-5">
          <MultiSelect label="附加条件" options={EXTRA_OPTIONS} value={extras} onChange={setExtras} />
        </div>

        <p className="mt-4 rounded-lg bg-slate-950/60 px-3 py-2 text-xs text-slate-400" aria-live="polite">
          当前组合：追加 {budget} 万
          {extraLabels.length > 0 ? `，附加 ${extraLabels.join("、")}` : "，无附加条件"}
        </p>
      </div>

      <p className="rounded-lg border border-dashed border-slate-800 px-3 py-2 text-xs text-slate-500">
        本步骤只做组件演示：不提交、不计分、不改状态。M2 起会接真实决策与计分。
      </p>
    </div>
  );
}
