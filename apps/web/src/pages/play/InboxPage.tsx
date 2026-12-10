import { useState } from "react";

import Modal from "../../components/Modal";
import { mockEmails } from "../../data/mockInbox";

export default function InboxPage() {
  const [selectedId, setSelectedId] = useState(mockEmails[0]?.id ?? "");
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [assistantOpen, setAssistantOpen] = useState(false);

  const selected = mockEmails.find((email) => email.id === selectedId) ?? mockEmails[0];
  const selectedOptionId = selected ? selections[selected.id] : undefined;
  const selectedOption = selected?.options.find((option) => option.id === selectedOptionId);

  return (
    <div className="flex h-full min-h-0">
      <section className="flex w-[22rem] shrink-0 flex-col border-r border-slate-800" aria-label="邮件列表">
        <div className="border-b border-slate-800 px-5 py-4">
          <h1 className="text-base font-semibold">收件箱</h1>
          <p className="mt-1 text-xs text-slate-500">{mockEmails.length} 封 · 未读 3</p>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {mockEmails.map((email) => {
            const active = email.id === selected?.id;
            const answered = Boolean(selections[email.id]);
            return (
              <li key={email.id}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => setSelectedId(email.id)}
                  className={[
                    "w-full border-b border-slate-800/70 px-5 py-4 text-left transition",
                    active ? "bg-sky-500/10" : "hover:bg-slate-800/40"
                  ].join(" ")}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={active ? "text-sm font-medium text-sky-200" : "text-sm font-medium text-slate-200"}>
                      {email.from}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-500">{email.time}</span>
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-300">{email.subject}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{email.preview}</p>
                  {answered ? <p className="mt-2 text-[11px] text-emerald-400">已选择</p> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="min-w-0 flex-1 overflow-y-auto" aria-label="邮件正文">
        {selected ? (
          <article className="mx-auto max-w-3xl px-8 py-8">
            <p className="text-xs uppercase tracking-[0.25em] text-slate-500">{selected.time}</p>
            <div className="mt-3 flex items-start justify-between gap-4">
              <h2 className="text-2xl font-semibold">{selected.subject}</h2>
              <button
                type="button"
                onClick={() => setAssistantOpen(true)}
                className="shrink-0 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
              >
                打开决策助手
              </button>
            </div>
            <div className="mt-4 flex items-center gap-3 border-b border-slate-800 pb-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-sm">
                {selected.from.slice(0, 1)}
              </div>
              <div>
                <p className="text-sm text-slate-200">{selected.from}</p>
                <p className="text-xs text-slate-500">{selected.role}</p>
              </div>
            </div>

            <div className="mt-6 space-y-4 text-[15px] leading-7 text-slate-300">
              {selected.body.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>

            <section className="mt-10" aria-label="决策选项">
              <h3 className="text-sm font-medium text-slate-300">你会怎么做？</h3>
              <div className="mt-3 space-y-2" role="radiogroup" aria-label="单选一个选项">
                {selected.options.map((option) => {
                  const checked = option.id === selectedOptionId;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => setSelections((current) => ({ ...current, [selected.id]: option.id }))}
                      className={[
                        "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition",
                        checked
                          ? "border-sky-500 bg-sky-500/10"
                          : "border-slate-800 hover:border-slate-600 hover:bg-slate-800/40"
                      ].join(" ")}
                    >
                      <span
                        className={[
                          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px]",
                          checked ? "border-sky-400 bg-sky-500 text-slate-950" : "border-slate-600 text-transparent"
                        ].join(" ")}
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                      <span className="min-w-0">
                        <span className={checked ? "block text-sm text-sky-100" : "block text-sm text-slate-200"}>
                          {option.label}
                        </span>
                        {option.hint ? <span className="mt-0.5 block text-xs text-slate-500">{option.hint}</span> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-slate-500" aria-live="polite">
                {selectedOption ? `已选择：${selectedOption.label}。提交与计分将在 S2 接入。` : "尚未选择。本步骤只做单选交互，不提交、不计分。"}
              </p>
            </section>

            <p className="mt-10 rounded-lg border border-dashed border-slate-800 px-4 py-3 text-xs text-slate-600">
              这是 S1.2 的演示邮件。作答选项、计分与真实数据将在后续步骤接入。
            </p>
          </article>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">暂无邮件</div>
        )}
      </section>

      <Modal
        open={assistantOpen && Boolean(selected)}
        onClose={() => setAssistantOpen(false)}
        title="决策助手"
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setAssistantOpen(false)}
              className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400"
            >
              关闭
            </button>
          </div>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">当前邮件</p>
              <p className="mt-1 text-slate-200">{selected.subject}</p>
              <p className="text-xs text-slate-500">
                {selected.from} · {selected.role}
              </p>
            </div>

            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">待决策选项</p>
              <ul className="mt-2 space-y-2">
                {selected.options.map((option) => (
                  <li key={option.id} className="rounded-lg border border-slate-800 px-3 py-2">
                    <span className="text-slate-200">{option.label}</span>
                    {option.hint ? <span className="mt-0.5 block text-xs text-slate-500">{option.hint}</span> : null}
                  </li>
                ))}
              </ul>
            </div>

            <p className="rounded-lg border border-dashed border-slate-800 px-3 py-2 text-xs text-slate-500">
              S1.3 演示：弹窗只做展示与开关，不提交、不计分。后续这里会承载“选项 + 滑块”的复合决策。
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}