import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api, errorMessage } from "../../lib/api";
import { DEMO_VERSION_ID } from "../../types/run";

interface ModuleManifest {
  id: string;
  name: string;
  status: "active" | "locked";
  reservedInterfaces?: { stateVars: string[]; operations: string[]; events: string[] };
}

export default function AuthorHomePage() {
  const [modules, setModules] = useState<ModuleManifest[]>([]);
  const [enabled, setEnabled] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get<{ enabledModules: string[]; modules: ModuleManifest[] }>(
          `/modules/author/${DEMO_VERSION_ID}`
        );
        if (cancelled) return;
        setModules(res.data.modules);
        setEnabled(res.data.enabledModules);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function toggle(id: string) {
    setSaved(false);
    setEnabled((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function onSave() {
    setError(null);
    setSaved(false);
    try {
      const res = await api.put<{ enabledModules: string[] }>(`/modules/author/${DEMO_VERSION_ID}`, {
        enabledModules: enabled
      });
      setEnabled(res.data.enabledModules);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/60 p-10">
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">教师端</p>
        <h1 className="mt-3 text-2xl font-semibold">赛前模块配置</h1>
        <p className="mt-2 text-sm text-slate-400">
          勾选要参与的模块。停用模块后，<strong className="text-slate-200">新开对局</strong>不会出现该模块的事件；已开对局保持原样。
        </p>

        {loading ? <p className="mt-6 text-sm text-slate-500">正在加载模块清单…</p> : null}

        <ul className="mt-6 space-y-2">
          {modules.map((module) => {
            const locked = module.status === "locked";
            const checked = enabled.includes(module.id);
            return (
              <li
                key={module.id}
                className={[
                  "flex items-center gap-3 rounded-xl border px-4 py-3",
                  locked ? "border-slate-800/60 bg-slate-900/40" : "border-slate-800"
                ].join(" ")}
              >
                <input
                  id={`module-${module.id}`}
                  type="checkbox"
                  checked={checked}
                  disabled={locked}
                  onChange={() => toggle(module.id)}
                  className="h-4 w-4 accent-sky-500"
                />
                <label htmlFor={`module-${module.id}`} className={locked ? "text-slate-500" : "text-slate-200"}>
                  <span className="font-medium">{module.name}</span>
                  <span className="ml-2 text-xs uppercase tracking-wider text-slate-500">{module.id}</span>
                  {locked ? <span className="ml-2 text-xs text-amber-400">锁定 · 仅预留接口（不可启用）</span> : null}
                </label>
              </li>
            );
          })}
        </ul>

        {error ? <p className="mt-4 text-sm text-rose-400">{error}</p> : null}
        {saved ? <p className="mt-4 text-sm text-emerald-400">已保存。新开对局将按此配置生效。</p> : null}

        <div className="mt-8 flex flex-wrap items-center gap-4 text-sm">
          <button
            type="button"
            onClick={() => void onSave()}
            className="rounded-xl bg-sky-500 px-5 py-2 font-medium text-slate-950 transition hover:bg-sky-400"
          >
            保存模块配置
          </button>
          <Link className="text-sky-400 hover:text-sky-300" to="/play">
            ← 返回学生端
          </Link>
        </div>
      </section>
    </main>
  );
}