import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { api, errorMessage } from "../../lib/api";
import { ROLES, type RunView } from "../../types/run";

function formatRemaining(ms: number | null): string {
  if (ms === null) return "—";
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

const BUSINESS_LABELS: Record<string, string> = {
  BudgetPool: "可用预算（万）",
  Revenue: "营收（万）",
  Cost: "成本（万）",
  Share: "市场份额",
  DeliveryEff: "交付效率"
};

export default function RunPage() {
  const { runId } = useParams();
  const [run, setRun] = useState<RunView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get<RunView>(`/runs/${runId}`);
        if (!cancelled) setRun(res.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [runId]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-sm text-rose-400">{error}</p>
        <Link className="mt-4 inline-block text-sm text-sky-400" to="/play/start">
          ← 返回选角色
        </Link>
      </div>
    );
  }

  if (!run) {
    return <div className="flex h-full items-center justify-center text-sm text-slate-500">正在加载对局…</div>;
  }

  const remaining = run.clock.quarterEndsAtMs === null ? null : run.clock.quarterEndsAtMs - run.clock.elapsedMs;
  const role = ROLES.find((item) => item.key === run.roleKey);
  const businessEntries = Object.entries(run.state.business);
  const orgEntries = Object.entries(run.state.org).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <header className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">对局进行中</p>
        <h1 className="mt-2 text-2xl font-semibold">{role ? role.name : run.roleKey}</h1>
        <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm text-slate-400">
          <span>
            第 <span className="text-slate-100">{run.clock.quarter}</span> 财季
          </span>
          <span>
            tick <span className="text-slate-100">{run.clock.tick}</span>
          </span>
          <span>
            本季剩余 <span className="text-slate-100 tabular-nums">{formatRemaining(remaining)}</span>
          </span>
          <span>
            剧本 <span className="text-slate-100">{run.versionId}</span>
          </span>
        </div>
        <p className="mt-3 text-xs text-slate-500">时钟与事件推进将在 S3 接入；本步只验证开局与初始状态落库。</p>
      </header>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 p-6">
          <h2 className="text-sm font-medium text-slate-300">业务状态</h2>
          <dl className="mt-4 space-y-2">
            {businessEntries.map(([key, value]) => (
              <div className="flex items-center justify-between" key={key}>
                <dt className="text-xs text-slate-500">{BUSINESS_LABELS[key] ?? key}</dt>
                <dd className="text-sm text-slate-100 tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-800 p-6">
          <h2 className="text-sm font-medium text-slate-300">组织状态（0–1）</h2>
          <dl className="mt-4 space-y-2">
            {orgEntries.map(([key, value]) => (
              <div className="flex items-center justify-between" key={key}>
                <dt className="text-xs text-slate-500">{key}</dt>
                <dd className="text-sm text-slate-100 tabular-nums">{value.toFixed(2)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-4 text-sm">
        <Link
          className="rounded-xl bg-sky-500 px-5 py-2.5 font-medium text-slate-950 transition hover:bg-sky-400"
          to={`/play/runs/${run.runId}/inbox`}
        >
          进入收件箱
        </Link>
        <Link className="text-sky-400 hover:text-sky-300" to={`/play/runs/${run.runId}/report`}>
          查看报告
        </Link>
        <Link className="text-sky-400 hover:text-sky-300" to="/play/start">
          再开一局
        </Link>
        <Link className="text-slate-400 hover:text-slate-200" to="/play">
          返回工作台
        </Link>
      </div>
    </div>
  );
}