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

interface EventMix {
  enabled: boolean;
  eventsPerRun: number;
  macroShare: number;
}

interface OrgConfig {
  departments: Record<string, string>;
  initial: {
    trust: Record<string, number>;
    morale: Record<string, number>;
    friction: Record<string, number>;
  };
}

const DEPT_ORDER = ["MKT", "OPS", "RND", "HR"];
const DEPT_NAMES: Record<string, string> = { MKT: "市场", OPS: "运营", RND: "研发", HR: "人力" };

const EMPTY_ORG: OrgConfig = {
  departments: { MKT: "市场", OPS: "运营", RND: "研发", HR: "人力" },
  initial: {
    trust: { MKT: 0.5, OPS: 0.5, RND: 0.5, HR: 0.5 },
    morale: { MKT: 0.55, OPS: 0.6, RND: 0.6, HR: 0.6 },
    friction: { "RND.OPS": 0.2 }
  }
};

export default function AuthorHomePage() {
  const [modules, setModules] = useState<ModuleManifest[]>([]);
  const [enabled, setEnabled] = useState<string[]>([]);
  const [org, setOrg] = useState<OrgConfig>(EMPTY_ORG);
  const [eventMix, setEventMix] = useState<EventMix>({ enabled: true, eventsPerRun: 5, macroShare: 0.2 });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  function setOrgField(section: "departments" | "trust" | "morale", key: string, value: string | number) {
    setSaved(false);
    setOrg((current) => {
      if (section === "departments") {
        return { ...current, departments: { ...current.departments, [key]: String(value) } };
      }
      return {
        ...current,
        initial: {
          ...current.initial,
          [section]: { ...current.initial[section], [key]: Number(value) }
        }
      };
    });
  }
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get<{ enabledModules: string[]; modules: ModuleManifest[]; org?: OrgConfig; eventMix?: EventMix }>(
          `/modules/author/${DEMO_VERSION_ID}`
        );
        if (cancelled) return;
        setModules(res.data.modules);
        setEnabled(res.data.enabledModules);
        if (res.data.org) setOrg(res.data.org);
        if (res.data.eventMix) setEventMix(res.data.eventMix);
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
      const res = await api.put<{ enabledModules: string[]; org?: OrgConfig; eventMix?: EventMix }>(`/modules/author/${DEMO_VERSION_ID}`, {
        enabledModules: enabled,
        org,
        eventMix
      });
      setEnabled(res.data.enabledModules);
      if (res.data.org) setOrg(res.data.org);
      if (res.data.eventMix) setEventMix(res.data.eventMix);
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

        <section className="mt-8 border-t border-slate-800 pt-6">
          <h2 className="text-sm font-semibold text-slate-200">事件配比</h2>
          <p className="mt-1 text-xs text-slate-500">控制一局投递多少事件、其中多少是宏观/危机。关闭则按剧本全部投递。</p>

          <label className="mt-4 flex items-center gap-2 text-sm text-slate-300">
            <input
              aria-label="启用配比"
              type="checkbox"
              checked={eventMix.enabled}
              onChange={(event) => {
                setSaved(false);
                setEventMix((current) => ({ ...current, enabled: event.target.checked }));
              }}
              className="h-4 w-4 accent-sky-500"
            />
            启用配比（按事件数抽样）
          </label>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-slate-400">
              每局事件数
              <input
                aria-label="每局事件数"
                type="number"
                min={1}
                max={10}
                value={eventMix.eventsPerRun}
                onChange={(event) => {
                  setSaved(false);
                  setEventMix((current) => ({ ...current, eventsPerRun: Number(event.target.value) }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="block text-xs text-slate-400">
              宏观/危机占比（%）
              <input
                aria-label="宏观占比"
                type="number"
                min={0}
                max={100}
                step={5}
                value={Math.round(eventMix.macroShare * 100)}
                onChange={(event) => {
                  setSaved(false);
                  setEventMix((current) => ({ ...current, macroShare: Number(event.target.value) / 100 }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>
        </section>

        <section className="mt-8 border-t border-slate-800 pt-6">
          <h2 className="text-sm font-semibold text-slate-200">组织配置（显示名与初值）</h2>
          <p className="mt-1 text-xs text-slate-500">只影响新开对局；已开对局冻结在开局时的配置。</p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {DEPT_ORDER.map((dept) => (
              <label key={dept} className="block text-xs text-slate-400">
                部门显示名（{DEPT_NAMES[dept]}）
                <input
                  aria-label={`部门名-${dept}`}
                  value={org.departments[dept] ?? ""}
                  maxLength={20}
                  onChange={(event) => setOrgField("departments", dept, event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </label>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {DEPT_ORDER.map((dept) => (
              <label key={`trust-${dept}`} className="block text-xs text-slate-400">
                {org.departments[dept]} 初始信任
                <input
                  aria-label={`信任-${dept}`}
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={org.initial.trust[dept] ?? 0.5}
                  onChange={(event) => setOrgField("trust", dept, event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </label>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {DEPT_ORDER.map((dept) => (
              <label key={`morale-${dept}`} className="block text-xs text-slate-400">
                {org.departments[dept]} 初始士气
                <input
                  aria-label={`士气-${dept}`}
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={org.initial.morale[dept] ?? 0.6}
                  onChange={(event) => setOrgField("morale", dept, event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </label>
            ))}
          </div>

          <label className="mt-4 block max-w-xs text-xs text-slate-400">
            研发 ↔ 运营 摩擦系数
            <input
              aria-label="摩擦-研发运营"
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={org.initial.friction["RND.OPS"] ?? 0.2}
              onChange={(event) =>
                setOrg((current) => ({
                  ...current,
                  initial: { ...current.initial, friction: { ...current.initial.friction, "RND.OPS": Number(event.target.value) } }
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </label>
        </section>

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