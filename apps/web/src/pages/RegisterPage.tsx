import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { useAuthStore } from "../store/auth";

export default function RegisterPage() {
  const status = useAuthStore((state) => state.status);
  const register = useAuthStore((state) => state.register);
  const pending = useAuthStore((state) => state.pending);
  const error = useAuthStore((state) => state.error);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const navigate = useNavigate();

  if (status === "authed") return <Navigate to="/dashboard" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const ok = await register(name, email, password);
    if (ok) navigate("/dashboard", { replace: true });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-10 shadow-2xl">
        <p className="text-xs uppercase tracking-[0.3em] text-sky-400">S0.2 · 注册</p>
        <h1 className="mt-3 text-2xl font-semibold">创建你的账号</h1>
        <p className="mt-2 text-sm text-slate-400">注册后自动创建一个默认组织</p>

        <form className="mt-8 space-y-4" onSubmit={onSubmit}>
          <label className="block text-sm">
            <span className="text-slate-300">姓名</span>
            <input
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 outline-none focus:border-sky-500"
              type="text"
              autoComplete="name"
              required
              maxLength={50}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="张三"
            />
          </label>

          <label className="block text-sm">
            <span className="text-slate-300">邮箱</span>
            <input
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 outline-none focus:border-sky-500"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
          </label>

          <label className="block text-sm">
            <span className="text-slate-300">密码（8–72 位）</span>
            <input
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 outline-none focus:border-sky-500"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="至少 8 位"
            />
          </label>

          {error ? <p className="text-sm text-rose-400">{error}</p> : null}

          <button
            className="w-full rounded-lg bg-sky-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
            type="submit"
            disabled={pending}
          >
            {pending ? "注册中…" : "注册并进入"}
          </button>
        </form>

        <p className="mt-6 text-sm text-slate-400">
          已经有账号？{" "}
          <Link className="text-sky-400 hover:text-sky-300" to="/login">
            直接登录
          </Link>
        </p>
      </section>
    </main>
  );
}
