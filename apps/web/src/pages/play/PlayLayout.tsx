import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";

import { useAuthStore } from "../../store/auth";

const navItems = [
  { to: "/play/inbox", label: "收件箱", icon: "✉" },
  { to: "/play", label: "工作台", icon: "▦", end: true }
];

export default function PlayLayout() {
  const [navOpen, setNavOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const nav = (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <p className="text-[11px] uppercase tracking-[0.3em] text-sky-400">学生端</p>
        <p className="mt-1 text-sm font-semibold text-slate-100">收件箱商业决策沙盘</p>
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setNavOpen(false)}
            className={({ isActive }) =>
              [
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                isActive ? "bg-sky-500/15 text-sky-300" : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
              ].join(" ")
            }
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
        <span className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600">
          <span aria-hidden="true">◔</span>
          报告（待开放）
        </span>
      </nav>

      <div className="border-t border-slate-800 px-4 py-4">
        <p className="truncate text-sm text-slate-300">{user?.name ?? user?.email}</p>
        <p className="truncate text-xs text-slate-500">{user?.organizationName ?? "—"}</p>
        <button
          className="mt-3 w-full rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-slate-100"
          type="button"
          onClick={onLogout}
        >
          退出登录
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100">
      <aside className="hidden w-60 shrink-0 border-r border-slate-800 bg-slate-900/40 lg:block">{nav}</aside>

      {navOpen ? (
        <div className="fixed inset-0 z-20 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/70" onClick={() => setNavOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-slate-800 bg-slate-900">{nav}</aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 lg:hidden">
          <button
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm"
            type="button"
            aria-label="打开导航"
            onClick={() => setNavOpen(true)}
          >
            ☰
          </button>
          <span className="text-sm text-slate-400">学生端 · 收件箱沙盘</span>
        </header>

        <main className="min-h-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
