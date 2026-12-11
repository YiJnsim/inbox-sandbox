import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import StatePanel from "../../components/StatePanel";
import { api, errorMessage } from "../../lib/api";
import { ROLES, type RunView } from "../../types/run";

function formatRemaining(ms: number | null): string {
  if (ms === null) return "—";
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export default function RunPage() {
  const { runId } = useParams();
  const [run, setRun] = useState<RunView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [orgLabels, setOrgLabels] = useState<Record<string, string>>({});
  const [replaying, setReplaying] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    let timer: number | undefined;

    async function load() {
      if (busy) return;
      busy = true;
      try {
        const res = await api.get<RunView>(`/runs/${runId}`);
        if (!cancelled) {
          setRun(res.data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        busy = false;
      }
    }

    void load();
    timer = window.setInterval(load, 1000);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [runId]);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ labels: Record<string, string> }>(`/runs/${runId}/org`)
      .then((res) => {
        if (!cancelled) setOrgLabels(res.data.labels);
      })
      .catch(() => {
        if (!cancelled) setOrgLabels({});
      });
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

  const finished = run.status === "finished";

  async function onReplay() {
    if (!run) return;
    setReplaying(true);
    setReplayError(null);
    try {
      const res = await api.post<RunView>(`/runs/${run.runId}/replay`);
      navigate(`/play/runs/${res.data.runId}`, { replace: true });
    } catch (err) {
      setReplayError(errorMessage(err));
    } finally {
      setReplaying(false);
    }
  }
  const remaining =
    finished || run.clock.quarterEndsAtMs === null ? null : Math.max(0, run.clock.quarterEndsAtMs - run.clock.elapsedMs);
  const role = ROLES.find((item) => item.key === run.roleKey);

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <header className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">{finished ? "对局结束" : "对局进行中"}</p>
        <h1 className="mt-2 text-2xl font-semibold">{role ? role.name : run.roleKey}</h1>
        <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm text-slate-400">
          <span>
            第 <span className="text-slate-100">{run.clock.quarter}</span> 财季
          </span>
          <span>
            tick <span className="text-slate-100">{run.clock.tick}</span>
          </span>
          <span>
            本季剩余{" "}
            <span className="text-slate-100 tabular-nums">{finished ? "—" : formatRemaining(remaining)}</span>
          </span>
          <span>
            剧本 <span className="text-slate-100">{run.versionId}</span>
          </span>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {finished
            ? "本局已走完全部财季，未作答的邮件已过期；事件自动投递（S3.6）尚未接入。"
            : "时钟由服务端推导，每秒刷新；状态会随决策变化并落库。"}
        </p>
      </header>

      <StatePanel state={run.state} labels={orgLabels} />

      {replayError ? <p className="mt-4 text-sm text-rose-400">{replayError}</p> : null}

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
        <button
          type="button"
          onClick={onReplay}
          disabled={replaying}
          className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-slate-100 disabled:opacity-50"
        >
          {replaying ? "正在复盘…" : "重开同种子局（复盘）"}
        </button>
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