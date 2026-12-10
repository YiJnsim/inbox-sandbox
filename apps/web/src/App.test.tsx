import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./lib/api", () => ({
  api: {
    get: vi.fn().mockRejectedValue(new Error("not logged in")),
    post: vi.fn()
  },
  errorMessage: () => "操作失败，请稍后再试"
}));

import App from "./App";
import { api } from "./lib/api";
import DashboardPage from "./pages/DashboardPage";
import { useAuthStore } from "./store/auth";

const mockedPost = api.post as unknown as { mockResolvedValueOnce: (value: unknown) => void };

beforeEach(() => {
  useAuthStore.setState({ user: null, status: "guest", error: null, pending: false });
});

describe("S0.2 前端路由与页面", () => {
  it("未登录访问 /dashboard 会被送回登录页", async () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "收件箱商业决策沙盘" })).toBeInTheDocument();
    expect(screen.getByLabelText("邮箱")).toBeInTheDocument();
    expect(screen.getByLabelText("密码")).toBeInTheDocument();
  });

  it("登录页有邮箱、密码、登录按钮和注册入口", () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "登录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "注册新账号" })).toHaveAttribute("href", "/register");
  });

  it("注册页有姓名、邮箱、密码字段", () => {
    render(
      <MemoryRouter initialEntries={["/register"]}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByLabelText("姓名")).toBeInTheDocument();
    expect(screen.getByLabelText("邮箱")).toBeInTheDocument();
    expect(screen.getByLabelText("密码（8–72 位）")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "注册并进入" })).toBeInTheDocument();
  });

  it("工作台显示登录用户的名字", () => {
    useAuthStore.setState({
      status: "authed",
      user: {
        id: "u1",
        email: "zhangsan@test.local",
        name: "张三",
        role: "author",
        tenantId: "t1",
        organizationName: "默认组织",
        createdAt: "2026-12-10T16:02:48.094Z"
      }
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <DashboardPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "你好，张三" })).toBeInTheDocument();
    expect(screen.getAllByText("zhangsan@test.local").length).toBeGreaterThan(0);
    expect(screen.getByText("默认组织")).toBeInTheDocument();
    expect(screen.getByText("2026-12-11 00:02:48")).toBeInTheDocument();
  });

  it("注册成功后自动进入工作台", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        user: { id: "u2", email: "wangwu@test.local", name: "王五", role: "author", tenantId: "t2" }
      }
    });

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <App />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText("姓名"), { target: { value: "王五" } });
    fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: "wangwu@test.local" } });
    fireEvent.change(screen.getByLabelText("密码（8–72 位）"), { target: { value: "Passw0rd!123" } });
    fireEvent.click(screen.getByRole("button", { name: "注册并进入" }));

    expect(await screen.findByRole("heading", { name: "你好，王五" })).toBeInTheDocument();
  });
});