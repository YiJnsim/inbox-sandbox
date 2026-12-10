import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { api, errorMessage } from "../../lib/api";
import { DEMO_VERSION_ID, ROLES, type RunView } from "../../types/run";

export default function StartPage() {
  const [roleKey, setRoleKey] = useState<string>(ROLES[0].key);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  async function onStart() {
    setPending(true);
    setError(null);
    try {
      const res = await api.post<RunView>("/runs", { versionId: DEMO_VERSION_ID, roleKey });
      navigate(`/play/runs/${res.data.runId}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <header>
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">开始新对局</p>
        <h1 className="mt-2 text-2xl font-semibold">选择你要扮演的角色</h1>
        <p className="mt-1 text-sm text-slate-400">角色决定你看到的收件箱与可动用的杠杆。本轮为单人模式。</p>
      </header>

      <div className="mt-8 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="选择角色">
        {ROLES.map((role) => {
          const checked = role.key === roleKey;
          return (
            <button
              key={role.key}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => setRoleKey(role.key)}
              className={[
                "rounded-xl border px-5 py-4 text-left transition",
                checked ? "border-sky-500 bg-sky-500/10" : "border-slate-800 hover:border-slate-600"
              ].join(" ")}
            >
              <div className="flex items-center justify-between">
                <span className={checked ? "text-sm font-medium text-sky-200" : "text-sm font-medium text-slate-200"}>
                  {role.name}
                </span>
                <span
                  className={[
                    "flex h-5 w-5 items-center justify-center rounded-full border text-[11px]",
                    checked ? "border-sky-400 bg-sky-500 text-slate-950" : "border-slate-600 text-transparent"
                  ].join(" ")}
                  aria-hidden="true"
                >
                  ✓
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500">{role.desc}</p>
            </button>
          );
        })}
      </div>

      {error ? <p className="mt-6 text-sm text-rose-400">{error}</p> : null}

      <div className="mt-8 flex items-center gap-3">
        <button
          type="button"
          onClick={onStart}
          disabled={pending}
          className="rounded-xl bg-sky-500 px-6 py-3 text-sm font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
        >
          {pending ? "正在开局…" : "开始对局"}
        </button>
        <span className="text-xs text-slate-500">演示剧本 demo-v1 · 4 个财季</span>
      </div>
    </div>
  );
}
