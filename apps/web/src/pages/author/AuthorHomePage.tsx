import { Link } from "react-router-dom";

export default function AuthorHomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-10">
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">教师端</p>
        <h1 className="mt-3 text-2xl font-semibold">作者工作区 · 建设中</h1>
        <p className="mt-3 text-sm text-slate-400">
          按约定，教师端路由固定在 <code className="text-sky-300">/author</code>。剧本、事件、键值等编辑能力将在 M5 落地，
          专家定键也会并入这里，不单独做端。
        </p>
        <Link className="mt-6 inline-block text-sm text-sky-400 hover:text-sky-300" to="/play">
          ← 返回学生端
        </Link>
      </section>
    </main>
  );
}
