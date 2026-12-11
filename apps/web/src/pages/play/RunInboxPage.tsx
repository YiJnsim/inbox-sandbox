import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import Modal from "../../components/Modal";
import { api, errorMessage } from "../../lib/api";
import type { DecisionReceipt, DecisionRecord, Delivery, RunView } from "../../types/run";

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `k-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function RunInboxPage() {
  const { runId } = useParams();
  const [items, setItems] = useState<Delivery[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DecisionReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [openedAt, setOpenedAt] = useState<number>(() => Date.now());
  const [now, setNow] = useState<number>(() => Date.now());
  const [runView, setRunView] = useState<RunView | null>(null);
  const [decisions, setDecisions] = useState<DecisionRecord[]>([]);
  const [crisisId, setCrisisId] = useState<string | null>(null);
  const [crisisChoice, setCrisisChoice] = useState<string | null>(null);
  const seenCrisis = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const [inboxRes, decisionsRes] = await Promise.all([
        api.get<{ items: Delivery[] }>(`/runs/${runId}/inbox`),
        api
          .get<{ items: DecisionRecord[] }>(`/runs/${runId}/decisions`)
          .catch(() => ({ data: { items: [] as DecisionRecord[] } }))
      ]);
      setItems(inboxRes.data.items);
      setDecisions(decisionsRes.data.items ?? []);
      setSelectedId((current) => current ?? inboxRes.data.items[0]?.delivery_id ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    void load();
    // 每 2 秒刷新一次收件箱：新事件按计划时刻到达，无需手动刷新
    const timer = window.setInterval(() => void load(), 2000);
    return () => window.clearInterval(timer);
  }, [load]);

  // 对局状态轮询：让收件箱也能看到财季、倒计时与结束态
  useEffect(() => {
    let cancelled = false;
    let busy = false;

    async function loadRun() {
      if (busy) return;
      busy = true;
      try {
        const res = await api.get<RunView>(`/runs/${runId}`);
        if (!cancelled) setRunView(res.data);
      } catch {
        // 状态轮询失败不打断作答，下一次再试
      } finally {
        busy = false;
      }
    }

    void loadRun();
    const timer = window.setInterval(loadRun, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [runId]);

  const finished = runView?.status === "finished";

  useEffect(() => {
    if (finished) void load();
  }, [finished, load]);

  const selected = items.find((item) => item.delivery_id === selectedId) ?? items[0];
  const answered = selected?.status === "answered";
  const answeredOptionId = selected
    ? decisions.find((decision) => decision.delivery_id === selected.delivery_id)?.optionId
    : undefined;
  // runView 未加载前也锁住，避免结束瞬间抢答
  const locked = answered || finished || !runView;

  // 参考计时：只在当前决策打开后计时，切换决策或刷新即重置；计分仍以服务端为准。
  useEffect(() => {
    setOpenedAt(Date.now());
    setNow(Date.now());
  }, [selectedId]);

  useEffect(() => {
    if (answered) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [answered, selectedId]);

  const elapsedSeconds = Math.max(0, Math.floor((now - openedAt) / 1000));
  const elapsedLabel = `${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, "0")}`;

  async function submit(delivery: Delivery, optionId: string, fromCrisis = false) {
    setPending(true);
    setError(null);
    try {
      const res = await api.post<DecisionReceipt>(
        `/runs/${runId}/decisions`,
        { delivery_id: delivery.delivery_id, interaction: "single", optionId },
        { headers: { "Idempotency-Key": newIdempotencyKey() } }
      );
      setReceipt(res.data);
      setSelectedId(delivery.delivery_id);
      setItems((current) =>
        current.map((item) => (item.delivery_id === delivery.delivery_id ? { ...item, status: "answered" } : item))
      );
      if (fromCrisis) {
        setCrisisId(null);
      }
    } catch (err) {
      setError(errorMessage(err));
      void load();
    } finally {
      setPending(false);
    }
  }

  async function onSubmit() {
    if (!selected || !choice) return;
    await submit(selected, choice);
  }

  const pendingCrisis = items.find((item) => item.type === "crisis" && item.status === "pending");
  const crisis = items.find((item) => item.delivery_id === crisisId) ?? null;
  const crisisOpen = Boolean(crisis);

  // 危机自动弹窗：每条危机只自动弹一次；关闭后仍可在列表里重新打开
  useEffect(() => {
    if (!pendingCrisis || !runView || runView.status === "finished") return;
    if (seenCrisis.current.has(pendingCrisis.delivery_id)) return;
    seenCrisis.current.add(pendingCrisis.delivery_id);
    setCrisisChoice(null);
    setCrisisId(pendingCrisis.delivery_id);
  }, [pendingCrisis, runView]);

  if (loading) {
    return <div className="flex h-full items-center justify-center text-sm text-slate-500">正在加载收件箱…</div>;
  }

  if (!selected) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-sm text-slate-400">收件箱里还没有决策。</p>
        <Link className="mt-4 inline-block text-sm text-sky-400" to={`/play/runs/${runId}`}>
          ← 返回对局
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0">
      <section className="flex w-[20rem] shrink-0 flex-col border-r border-slate-800" aria-label="决策列表">
        <div className="border-b border-slate-800 px-5 py-4">
          <h1 className="text-base font-semibold">收件箱</h1>
          <p className="mt-1 text-xs text-slate-500">{items.length} 条待处理</p>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {items.map((item) => {
            const active = item.delivery_id === selected.delivery_id;
            return (
              <li key={item.delivery_id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(item.delivery_id);
                    setReceipt(null);
                    setChoice(null);
                  }}
                  className={[
                    "w-full border-b border-slate-800/70 px-5 py-4 text-left transition",
                    active ? "bg-sky-500/10" : "hover:bg-slate-800/40"
                  ].join(" ")}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium text-slate-200">{String(item.narrative.from)}</span>
                    <span className="shrink-0 text-[11px] text-slate-500">{item.module}</span>
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-300">{String(item.narrative.subject ?? "")}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {item.status === "answered" ? "已作答" : item.status === "expired" ? "已过期" : "待作答"}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="min-w-0 flex-1 overflow-y-auto" aria-label="决策详情">
        <article className="mx-auto max-w-3xl px-8 py-8">
          {runView ? (
            <div
              className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2 text-xs"
              aria-label="对局状态"
            >
              <span className={finished ? "text-amber-300" : "text-sky-300"}>{finished ? "对局结束" : "对局进行中"}</span>
              <span className="text-slate-500">
                第 {runView.clock.quarter} 财季 · tick {runView.clock.tick}
              </span>
              <span className="text-slate-500">
                本季剩余{" "}
                <span className="tabular-nums text-slate-300">
                  {finished || runView.clock.quarterEndsAtMs === null
                    ? "—"
                    : `${Math.floor(Math.max(0, runView.clock.quarterEndsAtMs - runView.clock.elapsedMs) / 1000 / 60)}:${String(
                        Math.floor(Math.max(0, runView.clock.quarterEndsAtMs - runView.clock.elapsedMs) / 1000) % 60
                      ).padStart(2, "0")}`}
                </span>
              </span>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs uppercase tracking-[0.25em] text-slate-500">
              {selected.type} · {selected.module}
            </p>
            {selected.type === "crisis" && selected.status === "pending" && !finished ? (
              <button
                type="button"
                onClick={() => {
                  setCrisisChoice(null);
                  setCrisisId(selected.delivery_id);
                }}
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs text-rose-300 transition hover:border-rose-400"
              >
                处理危机
              </button>
            ) : null}
          </div>
          <h2 className="mt-3 text-2xl font-semibold">{String(selected.narrative.subject ?? "未命名决策")}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-400">
            <span>来自 {String(selected.narrative.from)}</span>
            {!answered && !finished ? (
              <span className="text-xs text-slate-500">
                参考计时 <span className="tabular-nums text-slate-300">{elapsedLabel}</span> · 计分以服务端送达起算
              </span>
            ) : null}
          </div>

          <p className="mt-6 whitespace-pre-line text-[15px] leading-7 text-slate-300">{selected.narrative.body}</p>

          <section className="mt-8" aria-label="决策选项">
            <h3 className="text-sm font-medium text-slate-300">你会怎么做？</h3>
            <div className="mt-3 space-y-2" role="radiogroup" aria-label="单选一个选项">
              {selected.options.map((option) => {
                const checked = option.id === (choice ?? answeredOptionId);
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    disabled={locked || pending}
                    onClick={() => setChoice(option.id)}
                    className={[
                      "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition disabled:cursor-not-allowed",
                      checked ? "border-sky-500 bg-sky-500/10" : "border-slate-800 hover:border-slate-600",
                      locked ? "opacity-60" : ""
                    ].join(" ")}
                  >
                    <span
                      aria-hidden="true"
                      className={[
                        "flex h-5 w-5 items-center justify-center rounded-full border text-[11px]",
                        checked ? "border-sky-400 bg-sky-500 text-slate-950" : "border-slate-600 text-transparent"
                      ].join(" ")}
                    >
                      ✓
                    </span>
                    <span className="text-sm text-slate-200">
                      {option.label}
                      {answered && option.id === answeredOptionId ? (
                        <span className="ml-2 text-xs text-emerald-400">你的选择</span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>

            {answered ? (
              <p className="mt-5 text-sm text-emerald-400">该决策已作答，不可重复提交。</p>
            ) : !runView ? null : finished ? (
              <p className="mt-5 text-sm text-amber-300">对局已结束，未作答的邮件已过期。</p>
            ) : (
              <button
                type="button"
                onClick={onSubmit}
                disabled={!choice || pending}
                className="mt-5 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
              >
                {pending ? "提交中…" : "提交决策"}
              </button>
            )}

            {error ? <p className="mt-3 text-sm text-rose-400">{error}</p> : null}

            {receipt ? (
              <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900/50 p-4" aria-label="作答回执">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500">作答回执</p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <dt className="text-slate-500">键表分</dt>
                  <dd className="text-slate-100 tabular-nums">{receipt.keyScore.toFixed(2)}</dd>
                  <dt className="text-slate-500">时间分</dt>
                  <dd className="text-slate-100 tabular-nums">{receipt.timeScore.toFixed(2)}</dd>
                  <dt className="text-slate-500">服务端计时</dt>
                  <dd className="text-slate-100 tabular-nums">{(receipt.scoredLatencyMs / 1000).toFixed(1)} 秒</dd>
                  <dt className="text-slate-500">输入序号</dt>
                  <dd className="text-slate-100 tabular-nums">#{receipt.inputSeq}</dd>
                </dl>
                <div className="mt-3 border-t border-slate-800 pt-3" aria-label="状态变化">
                  <p className="text-xs text-slate-500">状态变化</p>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                    <dt className="text-slate-500">对 CMO 的信任</dt>
                    <dd className="text-slate-100 tabular-nums">
                      {(receipt.newState.org["trust.CMO"] ?? 0).toFixed(2)}
                    </dd>
                    <dt className="text-slate-500">可用预算（万）</dt>
                    <dd className="text-slate-100 tabular-nums">{receipt.newState.business.BudgetPool ?? 0}</dd>
                    <dt className="text-slate-500">研发 ↔ 运营 摩擦</dt>
                    <dd className="text-slate-100 tabular-nums">
                      {(receipt.newState.org["friction.RND.OPS"] ?? 0).toFixed(2)}
                    </dd>
                  </dl>
                </div>
                <p className="mt-3 text-xs text-slate-500">计分以服务端送达起算，客户端计时仅供参考。</p>
                <Link className="mt-2 inline-block text-xs text-sky-400 hover:text-sky-300" to={`/play/runs/${runId}/report`}>
                  查看报告 →
                </Link>
                <p className="mt-1 text-xs text-slate-500">键值为占位评分，待 SME 校准；状态效果已按契约应用。</p>
              </div>
            ) : null}
          </section>

          <div className="mt-10 flex gap-4 text-sm">
            <Link className="text-sky-400 hover:text-sky-300" to={`/play/runs/${runId}`}>
              ← 返回对局
            </Link>
          </div>
        </article>
      </section>

      <Modal
        open={crisisOpen}
        onClose={() => setCrisisId(null)}
        title="突发危机"
        footer={
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">危机需要立即应对，超时按未处理计。</span>
            <button
              type="button"
              onClick={() => crisis && crisisChoice && void submit(crisis, crisisChoice, true)}
              disabled={!crisisChoice || pending || finished}
              className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-rose-400 disabled:opacity-50"
            >
              {pending ? "提交中…" : "提交应对"}
            </button>
          </div>
        }
      >
        {crisis ? (
          <div className="space-y-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-rose-300">黑天鹅事件</p>
              <p className="mt-1 text-slate-100">{String(crisis.narrative.subject ?? "")}</p>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-300">{crisis.narrative.body}</p>
            </div>

            <div className="space-y-2" role="radiogroup" aria-label="危机应对">
              {crisis.options.map((option) => {
                const checked = option.id === crisisChoice;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    disabled={finished || pending}
                    onClick={() => setCrisisChoice(option.id)}
                    className={[
                      "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition",
                      checked ? "border-rose-400 bg-rose-500/10" : "border-slate-800 hover:border-slate-600"
                    ].join(" ")}
                  >
                    <span
                      aria-hidden="true"
                      className={[
                        "flex h-5 w-5 items-center justify-center rounded-full border text-[11px]",
                        checked ? "border-rose-300 bg-rose-500 text-slate-950" : "border-slate-600 text-transparent"
                      ].join(" ")}
                    >
                      ✓
                    </span>
                    <span className="text-sm text-slate-200">{option.label}</span>
                  </button>
                );
              })}
            </div>

            {error ? <p className="text-sm text-rose-400">{error}</p> : null}

            <p className="text-xs text-slate-500">应对会影响媒体关系、舆情与预算；取消弹窗后可在收件箱里再次打开。</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}