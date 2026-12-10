import { useNavigate } from "react-router-dom";

import { useAuthStore } from "../store/auth";

function formatDateTime(iso: string | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(date);

  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}:${pick("second")}`;
}

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const rows: Array<{ label: string; value: string }> = [
    { label: "姓名", value: user?.name ?? "—" },
    { label: "邮箱", value: user?.email ?? "—" },
    { label: "组织", value: user?.organizationName ?? "—" },
    { label: "注册时间（北京时间）", value: formatDateTime(user?.createdAt) }
  ];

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

        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
          <h2 className="text-sm font-medium text-slate-300">账号信息</h2>
          <dl className="mt-4 divide-y divide-slate-800">
            {rows.map((row) => (
              <div className="flex items-center justify-between py-3" key={row.label}>
                <dt className="text-sm text-slate-400">{row.label}</dt>
                <dd className="text-sm text-slate-100">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-500">以上信息来自数据库（PostgreSQL），刷新不会变、重启容器也不会丢。</p>
        </section>
      </div>
    </main>
  );
}
