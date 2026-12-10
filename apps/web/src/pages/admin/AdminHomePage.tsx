import { Link } from "react-router-dom";

export default function AdminHomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-10">
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">管理端</p>
        <h1 className="mt-3 text-2xl font-semibold">管理后台 · 建设中</h1>
        <p className="mt-3 text-sm text-slate-400">
          按约定，管理端路由固定在 <code className="text-sky-300">/admin</code>，租户、用户与内容管理在后续阶段接入。
        </p>
        <Link className="mt-6 inline-block text-sm text-sky-400 hover:text-sky-300" to="/play">
          ← 返回学生端
        </Link>
      </section>
    </main>
  );
}
