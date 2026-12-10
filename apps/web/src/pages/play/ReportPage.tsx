import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { api, errorMessage } from "../../lib/api";
import type { RunReport } from "../../types/run";

const MODULE_LABELS: Record<string, string> = {
  MKT: "营销与公关",
  OPS: "供应链与运营",
  RND: "研发与产品",
  HR: "人力资源"
};

function score(value: number | null): string {
  return value === null ? "—" : value.toFixed(2);
}

export default function ReportPage() {
  const { runId } = useParams();
  const [report, setReport] = useState<RunReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get<RunReport>(`/runs/${runId}/report`);
        if (!cancelled) setReport(res.data);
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
        <Link className="mt-4 inline-block text-sm text-sky-400" to={`/play/runs/${runId}`}>
          ← 返回对局
        </Link>
      </div>
    );
  }

  if (!report) {
    return <div className="flex h-full items-center justify-center text-sm text-slate-500">正在生成报告…</div>;
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-sky-400">对局报告</p>
          <h1 className="mt-2 text-2xl font-semibold">三通道计分（键表 / 状态 / 时间）</h1>
        </div>
        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs text-amber-300">
          {report.status === "provisional" ? "provisional · 状态分待接入" : "final"}
        </span>
      </header>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">总分</p>
        <p className="mt-2 text-3xl font-semibold text-slate-100">
          {report.total === null ? "暂不可计算" : report.total.toFixed(1)}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          按契约：状态结果分尚未接入（S3.2 落地），非零权重分量缺失时不用 0 冒充，模块分与总分保持 null。
        </p>
      </section>

      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-900/70 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3 font-medium">模块</th>
              <th className="px-5 py-3 font-medium">权重</th>
              <th className="px-5 py-3 font-medium">键表分</th>
              <th className="px-5 py-3 font-medium">状态分</th>
              <th className="px-5 py-3 font-medium">时间分</th>
              <th className="px-5 py-3 font-medium">模块分</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {report.modules.map((module) => (
              <tr key={module.module}>
                <td className="px-5 py-3">
                  <span className="text-slate-200">{module.module}</span>
                  <span className="ml-2 text-xs text-slate-500">{MODULE_LABELS[module.module] ?? ""}</span>
                </td>
                <td className="px-5 py-3 tabular-nums text-slate-400">{Math.round(module.normalizedWeight * 100)}%</td>
                <td className="px-5 py-3 tabular-nums text-slate-100">{score(module.keyScore)}</td>
                <td className="px-5 py-3 text-slate-500">{module.stateScore === null ? "待接入" : score(module.stateScore)}</td>
                <td className="px-5 py-3 tabular-nums text-slate-100">{score(module.timeScore)}</td>
                <td className="px-5 py-3 tabular-nums text-slate-500">{score(module.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="mt-4 text-xs text-slate-500">
        “—”表示该模块本轮没有可计证据，按契约记为 null，不填 0。键值为占位评分，待 SME 校准。
      </p>

      <div className="mt-8 flex gap-4 text-sm">
        <Link className="text-sky-400 hover:text-sky-300" to={`/play/runs/${runId}`}>
          ← 返回对局
        </Link>
        <Link className="text-slate-400 hover:text-slate-200" to="/play">
          返回工作台
        </Link>
      </div>
    </div>
  );
}
