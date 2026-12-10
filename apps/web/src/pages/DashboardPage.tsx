import { useNavigate } from "react-router-dom";

import { useAuthStore } from "../store/auth";

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/60 px-6 py-4">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-sky-400">工作台</p>
            <h1 className="mt-1 text-xl font-semibold">你好，{user?.name ?? user?.email}</h1>
            <p className="text-sm text-slate-400">{user?.email}</p>
          </div>
          <button
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-slate-100"
            type="button"
            onClick={onLogout}
          >
            退出登录
          </button>
        </header>

        <section className="mt-6 rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-500">
          工作台目前是空的。下一阶段（S0.3）会在这里显示来自数据库的账号信息。
        </section>
      </div>
    </main>
  );
}
