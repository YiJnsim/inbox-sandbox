export default function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/60 p-10 shadow-2xl">
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">S0.1 · 行走骨架</p>
        <h1 className="mt-4 text-6xl font-bold tracking-tight">Hello</h1>
        <p className="mt-3 text-lg text-slate-300">收件箱式商业决策沙盘</p>
        <p className="mt-1 text-sm text-slate-400">前端 React · 后端 Express · 数据库 PostgreSQL</p>
        <div className="mt-8 flex items-center gap-3">
          <a
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400"
            href="/api/health"
          >
            查看健康检查
          </a>
          <span className="text-xs text-slate-500">/api/health</span>
        </div>
      </section>
    </main>
  );
}
