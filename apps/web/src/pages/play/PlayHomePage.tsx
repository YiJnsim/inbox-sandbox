import { Link } from "react-router-dom";

import { useAuthStore } from "../../store/auth";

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

export default function PlayHomePage() {
  const user = useAuthStore((state) => state.user);

  const rows: Array<{ label: string; value: string }> = [
    { label: "姓名", value: user?.name ?? "—" },
    { label: "邮箱", value: user?.email ?? "—" },
    { label: "组织", value: user?.organizationName ?? "—" },
    { label: "注册时间（北京时间）", value: formatDateTime(user?.createdAt) }
  ];

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <header>
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">学生端</p>
        <h1 className="mt-2 text-2xl font-semibold">你好，{user?.name ?? user?.email}</h1>
        <p className="mt-1 text-sm text-slate-400">{user?.email}</p>
      </header>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-medium text-slate-950 transition hover:bg-sky-400"
          to="/play/start"
        >
          开始新对局
          <span aria-hidden="true">→</span>
        </Link>
        <Link
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-5 py-3 text-sm text-slate-300 transition hover:border-slate-500 hover:text-slate-100"
          to="/play/inbox"
        >
          进入收件箱
        </Link>
      </div>

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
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
  );
}