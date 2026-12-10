import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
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
import InboxPage from "./pages/play/InboxPage";
import RunPage from "./pages/play/RunPage";
import StartPage from "./pages/play/StartPage";
import PlayHomePage from "./pages/play/PlayHomePage";
import PlayLayout from "./pages/play/PlayLayout";
import { useAuthStore } from "./store/auth";

const mockedPost = api.post as unknown as { mockResolvedValueOnce: (value: unknown) => void };

const runFixture = {
  runId: "r1",
  versionId: "demo-v1",
  roleKey: "CEO",
  status: "active" as const,
  clockConfig: { quarters: 4, tickUnit: "week" as const, ticksPerQuarter: 13, tickSeconds: 60 },
  clock: { quarter: 1, tick: 0, elapsedMs: 0, nextTickAtMs: 60000, quarterEndsAtMs: 780000 },
  state: {
    business: { BudgetPool: 1000, Revenue: 0, Cost: 0, Share: 0.2, DeliveryEff: 1 },
    org: { "trust.CMO": 0.5, "trust.CTO": 0.5, "morale.OPS": 0.6 }
  }
};

const authedUser = {
  id: "u1",
  email: "zhangsan@test.local",
  name: "张三",
  role: "author",
  tenantId: "t1",
  organizationName: "默认组织",
  createdAt: "2026-12-10T16:02:48.094Z"
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: null, status: "guest", error: null, pending: false });
});

describe("S1.1 学生端与收件箱", () => {
  it("未登录访问 /play/inbox 会被送回登录页", async () => {
    render(
      <MemoryRouter initialEntries={["/play/inbox"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "收件箱商业决策沙盘" })).toBeInTheDocument();
  });

  it("登录页与注册页字段齐全", () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByLabelText("邮箱")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "登录" })).toBeInTheDocument();

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByLabelText("姓名")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "注册并进入" })).toBeInTheDocument();
  });

  it("注册成功后进入学生端首页", async () => {
    mockedPost.mockResolvedValueOnce({ data: { user: { ...authedUser, id: "u2", name: "王五" } } });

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

  it("学生端首页显示账号与组织信息", () => {
    useAuthStore.setState({ status: "authed", user: authedUser });

    render(
      <MemoryRouter>
        <PlayHomePage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "你好，张三" })).toBeInTheDocument();
    expect(screen.getByText("默认组织")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /进入收件箱/ })).toHaveAttribute("href", "/play/inbox");
  });

  it("收件箱三栏：默认打开第一封，点击第二封切换正文", () => {
    render(<InboxPage />);

    expect(screen.getByLabelText("邮件列表")).toBeInTheDocument();
    expect(screen.getByLabelText("邮件正文")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Q3 投流预算追加申请" })).toBeInTheDocument();
    expect(within(screen.getByLabelText("邮件列表")).getAllByRole("button")).toHaveLength(3);

    fireEvent.click(screen.getByText("核心供应商交期推迟两周"));

    expect(screen.getByRole("heading", { name: "核心供应商交期推迟两周" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Q3 投流预算追加申请" })).not.toBeInTheDocument();
  });

  it("S1.2 选项单选互斥，切换邮件后各自记住", () => {
    render(<InboxPage />);

    const approve = screen.getByRole("radio", { name: /批准追加 200 万/ });
    const reject = screen.getByRole("radio", { name: /驳回，保住研发预算/ });
    expect(approve).toHaveAttribute("aria-checked", "false");

    fireEvent.click(approve);
    expect(approve).toHaveAttribute("aria-checked", "true");

    fireEvent.click(reject);
    expect(reject).toHaveAttribute("aria-checked", "true");
    expect(approve).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByText("核心供应商交期推迟两周"));
    fireEvent.click(screen.getByRole("radio", { name: /启用备用供应商/ }));

    fireEvent.click(screen.getByText("Q3 投流预算追加申请"));
    expect(screen.getByRole("radio", { name: /驳回，保住研发预算/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/已选择：驳回，保住研发预算/)).toBeInTheDocument();
  });

  it("S1.3 弹窗：打开、ESC 关闭、遮罩关闭、焦点回归", () => {
    render(<InboxPage />);

    const trigger = screen.getByRole("button", { name: "打开决策助手" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("heading", { name: "决策助手" })).toBeInTheDocument();
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByTestId("modal-overlay"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("S1.4 决策助手内滑块与多选可用，关闭后重置", () => {
    render(<InboxPage />);

    fireEvent.click(screen.getByRole("button", { name: "打开决策助手" }));

    const slider = screen.getByRole("slider", { name: "追加预算额度" });
    expect((slider as HTMLInputElement).value).toBe("100");

    fireEvent.change(slider, { target: { value: "160" } });
    expect(screen.getByText("160万")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: /加对赌目标/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /分两期投放/ }));
    expect(screen.getByText(/附加 加对赌目标、分两期投放/)).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "打开决策助手" }));
    expect((screen.getByRole("slider", { name: "追加预算额度" }) as HTMLInputElement).value).toBe("100");
    expect(screen.getByRole("checkbox", { name: /加对赌目标/ })).not.toBeChecked();
  });

  it("S2.1 选角色开局：POST /api/runs 带 versionId 与 roleKey", async () => {
    mockedPost.mockResolvedValueOnce({ data: runFixture });

    render(
      <MemoryRouter initialEntries={["/play/start"]}>
        <Routes>
          <Route path="/play/start" element={<StartPage />} />
          <Route path="/play/runs/:runId" element={<div>run-ok</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getAllByRole("radio")).toHaveLength(5);
    fireEvent.click(screen.getByRole("radio", { name: /首席营销官 CMO/ }));
    fireEvent.click(screen.getByRole("button", { name: "开始对局" }));

    expect(await screen.findByText("run-ok")).toBeInTheDocument();
    expect((api.post as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]).toEqual([
      "/runs",
      { versionId: "demo-v1", roleKey: "CMO" }
    ]);
  });

  it("S2.1 对局页展示角色、财季与双层状态", async () => {
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({ data: runFixture });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1"]}>
        <Routes>
          <Route path="/play/runs/:runId" element={<RunPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "首席执行官 CEO" })).toBeInTheDocument();
    expect(screen.getByText("1000")).toBeInTheDocument();
    expect(screen.getAllByText("0.50").length).toBeGreaterThan(0);
    expect(screen.getByText("本季剩余")).toBeInTheDocument();
  });

  it("窄屏有打开导航的按钮（左栏可收起）", () => {
    useAuthStore.setState({ status: "authed", user: authedUser });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<PlayLayout />}>
            <Route index element={<div>内容</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "打开导航" })).toBeInTheDocument();
    expect(screen.getByText("收件箱商业决策沙盘")).toBeInTheDocument();
  });
});