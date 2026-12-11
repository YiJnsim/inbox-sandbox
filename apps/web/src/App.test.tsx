import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./lib/api", () => ({
  api: {
    get: vi.fn().mockRejectedValue(new Error("not logged in")),
    post: vi.fn(),
    put: vi.fn()
  },
  errorMessage: () => "操作失败，请稍后再试"
}));

import App from "./App";
import { api } from "./lib/api";
import ReportPage from "./pages/play/ReportPage";
import StatePanel from "./components/StatePanel";
import AuthorHomePage from "./pages/author/AuthorHomePage";
import RunInboxPage from "./pages/play/RunInboxPage";
import RunPage from "./pages/play/RunPage";
import StartPage from "./pages/play/StartPage";
import PlayHomePage from "./pages/play/PlayHomePage";
import PlayLayout from "./pages/play/PlayLayout";
import { useAuthStore } from "./store/auth";

const mockedPost = api.post as unknown as { mockResolvedValueOnce: (value: unknown) => void };

const runFixture = {
  runId: "r1",
  versionId: "demo-v3",
  roleKey: "CEO",
  status: "active" as const,
  clockConfig: { quarters: 4, tickUnit: "week" as const, ticksPerQuarter: 13, tickSeconds: 60 },
  clock: { quarter: 1, tick: 0, elapsedMs: 0, nextTickAtMs: 60000, quarterEndsAtMs: 780000 },
  state: {
    business: { BudgetPool: 1000, Revenue: 0, Cost: 0, Share: 0.2, DeliveryEff: 1 },
    org: { "trust.CMO": 0.5, "trust.CTO": 0.5, "morale.OPS": 0.6, "friction.RND.OPS": 0.2, TechDebt: 0.3 }
  }
};

const deliveryFixture = {
  delivery_id: "dl_1",
  event_def_id: "ev2_budget",
  deliverySeq: 1,
  module: "MKT",
  kind: "decision",
  type: "normal",
  narrative: { from: "CMO", channel: "email", subject: "Q3 投流预算追加申请", body: "申请追加 200 万投流预算。" },
  deliveredAtMs: 0,
  deadlineAtMs: 300000,
  status: "pending",
  selection: { mode: "one" },
  options: [
    { id: "approve", label: "批准追加 200 万", interaction: "single" },
    { id: "reject", label: "驳回，保住研发预算", interaction: "single" },
    { id: "half", label: "折半 100 万＋对赌目标", interaction: "single" }
  ]
};

const crisisFixture = {
  delivery_id: "dl_crisis",
  event_def_id: "ev2_crisis",
  deliverySeq: 6,
  module: "MKT",
  kind: "decision",
  type: "crisis",
  narrative: {
    from: "CMO",
    channel: "popup",
    subject: "突发：供应商违规原料被媒体曝光",
    body: "媒体曝光我们的供应商使用违规原料，需要立即定调。"
  },
  deliveredAtMs: 45000,
  deadlineAtMs: 120000,
  status: "pending",
  selection: { mode: "one" },
  options: [
    { id: "recall", label: "立即公开召回并道歉", interaction: "single" },
    { id: "silent", label: "低调处理，先压热度", interaction: "single" },
    { id: "blame", label: "把责任推给供应商", interaction: "single" }
  ]
};

const receiptFixture = {
  delivery_id: "dl_1",
  inputSeq: 1,
  acceptedAtMs: 12000,
  scoredLatencyMs: 12000,
  keyScore: 0.8,
  timeScore: 1,
  newState: { business: { BudgetPool: 800 }, org: { "trust.CMO": 0.7, "friction.RND.OPS": 0.4 } }
};

const reportFixture = {
  runId: "r1",
  status: "provisional" as const,
  total: null,
  modules: [
    { module: "MKT", normalizedWeight: 0.3, keyScore: 0.8, stateScore: null, timeScore: 1, total: null },
    { module: "OPS", normalizedWeight: 0.25, keyScore: null, stateScore: null, timeScore: null, total: null },
    { module: "RND", normalizedWeight: 0.25, keyScore: null, stateScore: null, timeScore: null, total: null },
    { module: "HR", normalizedWeight: 0.2, keyScore: null, stateScore: null, timeScore: null, total: null }
  ]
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

afterEach(() => {
  const get = api.get as unknown as { mockReset: () => void; mockRejectedValue: (error: Error) => void };
  get.mockReset();
  get.mockRejectedValue(new Error("not logged in"));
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
      { versionId: "demo-v3", roleKey: "CMO" }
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

  it("S3.1 状态面板：双层分组与中文标签", async () => {
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({ data: runFixture });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1"]}>
        <Routes>
          <Route path="/play/runs/:runId" element={<RunPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("对 CMO 的信任")).toBeInTheDocument();
    expect(screen.getByText("运营士气")).toBeInTheDocument();
    expect(screen.getByText("研发 ↔ 运营 摩擦")).toBeInTheDocument();
    expect(screen.getByText("技术债")).toBeInTheDocument();
    expect(screen.getByLabelText("业务状态")).toBeInTheDocument();
    expect(screen.getByLabelText("组织状态")).toBeInTheDocument();
  });

  it("S2.2 对局收件箱：选选项提交，显示契约回执", async () => {
    (api.get as unknown as { mockImplementation: (fn: (url: string) => Promise<unknown>) => void }).mockImplementation((url: string) =>
      Promise.resolve(url.endsWith("/inbox") ? { data: { items: [deliveryFixture] } } : { data: runFixture })
    );
    (api.post as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({ data: receiptFixture });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Q3 投流预算追加申请" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /批准追加 200 万/ }));
    fireEvent.click(screen.getByRole("button", { name: "提交决策" }));

    expect(await screen.findByText("0.80")).toBeInTheDocument();
    expect(screen.getByText("1.00")).toBeInTheDocument();
    expect(screen.getByText("该决策已作答，不可重复提交。")).toBeInTheDocument();
    expect(screen.getByLabelText("状态变化")).toHaveTextContent("0.70");
    expect(screen.getByLabelText("状态变化")).toHaveTextContent("800");
    expect(screen.getByLabelText("状态变化")).toHaveTextContent("0.40");

    const calls = (api.post as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(calls[0]?.[0]).toBe("/runs/r1/decisions");
    expect(calls[0]?.[1]).toEqual({ delivery_id: "dl_1", interaction: "single", optionId: "approve" });
    const config = calls[0]?.[2] as { headers: Record<string, string> };
    expect(typeof config.headers["Idempotency-Key"]).toBe("string");
    expect(config.headers["Idempotency-Key"].length).toBeGreaterThan(10);
  });

  it("S2.2 已作答的决策不可再选", async () => {
    (api.get as unknown as { mockImplementation: (fn: (url: string) => Promise<unknown>) => void }).mockImplementation((url: string) =>
      Promise.resolve(url.endsWith("/inbox") ? { data: { items: [{ ...deliveryFixture, status: "answered" }] } } : { data: runFixture })
    );

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("该决策已作答，不可重复提交。")).toBeInTheDocument();
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }
  });

  it("S2.3 决策页有参考计时，并且每秒更新", async () => {
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({ data: { items: [deliveryFixture] } });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/参考计时/)).toBeInTheDocument();
    expect(screen.getByText("0:00")).toBeInTheDocument();

    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(screen.getByText(/0:0[12]/)).toBeInTheDocument();
  });

  it("S2.4 报告：两通道分可见，无证据模块为 —，总分为 null 不填 0", async () => {
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({ data: reportFixture });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/report"]}>
        <Routes>
          <Route path="/play/runs/:runId/report" element={<ReportPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("暂不可计算")).toBeInTheDocument();
    expect(screen.getByText("0.80")).toBeInTheDocument();
    expect(screen.getByText("1.00")).toBeInTheDocument();
    expect(screen.getByText("30%")).toBeInTheDocument();
    expect(screen.getAllByText("待接入").length).toBeGreaterThan(0);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.getByText(/provisional/)).toBeInTheDocument();
  });

  it("S3.3 对局页显示实时倒计时与 tick", async () => {
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({
      data: {
        ...runFixture,
        clock: { quarter: 1, tick: 2, elapsedMs: 10000, nextTickAtMs: 15000, quarterEndsAtMs: 30000 }
      }
    });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1"]}>
        <Routes>
          <Route path="/play/runs/:runId" element={<RunPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("0:20")).toBeInTheDocument();
    expect(screen.getByText("tick")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("S3.3 对局结束时显示结束态，倒计时停止", async () => {
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({
      data: {
        ...runFixture,
        status: "finished",
        clock: { quarter: 4, tick: 24, elapsedMs: 120000, nextTickAtMs: null, quarterEndsAtMs: null }
      }
    });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1"]}>
        <Routes>
          <Route path="/play/runs/:runId" element={<RunPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("对局结束")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText(/本局已走完全部财季/)).toBeInTheDocument();
  });

  it("S3.3 收件箱显示对局结束并锁定作答", async () => {
    (api.get as unknown as { mockImplementation: (fn: (url: string) => Promise<unknown>) => void }).mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith("/inbox")
          ? { data: { items: [deliveryFixture] } }
          : {
              data: {
                ...runFixture,
                status: "finished",
                clock: { quarter: 4, tick: 24, elapsedMs: 120000, nextTickAtMs: null, quarterEndsAtMs: null }
              }
            }
      )
    );

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("对局结束")).toBeInTheDocument();
    expect(await screen.findByText("对局已结束，未作答的邮件已过期。")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /批准追加 200 万/ })).toBeDisabled();
  });

  it("作答后回显所选选项（打勾 + 你的选择）", async () => {
    (api.get as unknown as { mockImplementation: (fn: (url: string) => Promise<unknown>) => void }).mockImplementation((url: string) => {
      if (url.endsWith("/decisions")) {
        return Promise.resolve({
          data: {
            items: [
              {
                delivery_id: "dl_1",
                inputSeq: 1,
                optionId: "reject",
                acceptedAtMs: 12000,
                scoredLatencyMs: 12000,
                keyScore: 0,
                timeScore: 1
              }
            ]
          }
        });
      }
      if (url.endsWith("/inbox")) {
        return Promise.resolve({ data: { items: [{ ...deliveryFixture, status: "answered" }] } });
      }
      return Promise.resolve({ data: runFixture });
    });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole("radio", { name: /驳回，保住研发预算/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("你的选择")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /批准追加 200 万/ })).toHaveAttribute("aria-checked", "false");
  });

  it("S3.8 危机自动弹窗：选择应对并提交", async () => {
    (api.get as unknown as { mockImplementation: (fn: (url: string) => Promise<unknown>) => void }).mockImplementation((url: string) =>
      Promise.resolve(url.endsWith("/inbox") ? { data: { items: [deliveryFixture, crisisFixture] } } : { data: runFixture })
    );
    (api.post as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({
      data: { ...receiptFixture, delivery_id: "dl_crisis" }
    });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("突发危机")).toBeInTheDocument();
    expect(within(dialog).getByText(/供应商违规原料/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("radio", { name: /立即公开召回并道歉/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "提交应对" }));

    const calls = (api.post as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(calls[0]?.[1]).toEqual({ delivery_id: "dl_crisis", interaction: "single", optionId: "recall" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("S3.8 危机提交失败时错误显示在弹窗内", async () => {
    (api.get as unknown as { mockImplementation: (fn: (url: string) => Promise<unknown>) => void }).mockImplementation((url: string) =>
      Promise.resolve(url.endsWith("/inbox") ? { data: { items: [deliveryFixture, crisisFixture] } } : { data: runFixture })
    );
    (api.post as unknown as { mockRejectedValueOnce: (reason: unknown) => void }).mockRejectedValueOnce(new Error("network"));

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("radio", { name: /立即公开召回并道歉/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "提交应对" }));

    expect(await within(dialog).findByText("操作失败，请稍后再试")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("S3.8 关闭危机弹窗后可从收件箱重新打开", async () => {
    (api.get as unknown as { mockImplementation: (fn: (url: string) => Promise<unknown>) => void }).mockImplementation((url: string) =>
      Promise.resolve(url.endsWith("/inbox") ? { data: { items: [deliveryFixture, crisisFixture] } } : { data: runFixture })
    );

    render(
      <MemoryRouter initialEntries={["/play/runs/r1/inbox"]}>
        <Routes>
          <Route path="/play/runs/:runId/inbox" element={<RunInboxPage />} />
        </Routes>
      </MemoryRouter>
    );

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "关闭弹窗" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("突发：供应商违规原料被媒体曝光"));
    fireEvent.click(screen.getByRole("button", { name: "处理危机" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("S3.9 复盘按钮：调用复盘接口并进入新局", async () => {
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({ data: runFixture });
    (api.post as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({
      data: { ...runFixture, runId: "r2" }
    });

    render(
      <MemoryRouter initialEntries={["/play/runs/r1"]}>
        <Routes>
          <Route path="/play/runs/:runId" element={<RunPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "重开同种子局（复盘）" }));

    await waitFor(() => {
      const calls = (api.post as unknown as { mock: { calls: unknown[][] } }).mock.calls;
      expect(calls[0]?.[0]).toBe("/runs/r1/replay");
    });
  });

  it("S4.1 教师端模块开关：取消 MKT 并保存", async () => {
    const modules = [
      { id: "MKT", name: "市场", status: "active" },
      { id: "OPS", name: "运营", status: "active" },
      { id: "RND", name: "研发", status: "active" },
      { id: "HR", name: "人力", status: "active" },
      { id: "FIN", name: "财务", status: "locked", reservedInterfaces: { stateVars: [], operations: [], events: [] } }
    ];
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({
      data: { enabledModules: ["MKT", "OPS", "RND", "HR"], modules }
    });
    (api.put as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({
      data: { enabledModules: ["OPS", "RND", "HR"] }
    });

    render(
      <MemoryRouter initialEntries={["/author"]}>
        <Routes>
          <Route path="/author" element={<AuthorHomePage />} />
        </Routes>
      </MemoryRouter>
    );

    const mkt = await screen.findByRole("checkbox", { name: /市场/ });
    expect(mkt).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /财务/ })).toBeDisabled();

    fireEvent.click(mkt);
    fireEvent.click(screen.getByRole("button", { name: "保存模块配置" }));

    await waitFor(() => {
      const calls = (api.put as unknown as { mock: { calls: unknown[][] } }).mock.calls;
      expect(calls[0]?.[0]).toBe("/modules/author/demo-v3");
      expect(calls[0]?.[1]).toMatchObject({
        enabledModules: ["OPS", "RND", "HR"],
        org: expect.any(Object),
        eventMix: expect.objectContaining({ enabled: expect.any(Boolean), eventsPerRun: expect.any(Number) })
      });
    });
    expect(await screen.findByText("已保存。新开对局将按此配置生效。")).toBeInTheDocument();
  });

  it("S4.3 状态面板显示自定义部门名", () => {
    render(
      <StatePanel
        state={{
          business: { BudgetPool: 1000, Revenue: 0, Cost: 0, Share: 0.2, DeliveryEff: 1 },
          org: { "trust.CMO": 0.5, "morale.MKT": 0.55, "friction.RND.OPS": 0.2 }
        }}
        labels={{ CMO: "销售中心", MKT: "销售中心", RND: "研发", OPS: "运营" }}
      />
    );

    expect(screen.getByText("对 销售中心 的信任")).toBeInTheDocument();
    expect(screen.getByText("销售中心士气")).toBeInTheDocument();
    expect(screen.getByText("研发 ↔ 运营 摩擦")).toBeInTheDocument();
  });

  it("S4.4 教师端配比：默认 5 封 20%，可关闭", async () => {
    const modules = [{ id: "MKT", name: "市场", status: "active" }];
    (api.get as unknown as { mockResolvedValueOnce: (value: unknown) => void }).mockResolvedValueOnce({
      data: {
        enabledModules: ["MKT"],
        modules,
        org: undefined,
        eventMix: { enabled: true, eventsPerRun: 5, macroShare: 0.2 }
      }
    });

    render(
      <MemoryRouter initialEntries={["/author"]}>
        <Routes>
          <Route path="/author" element={<AuthorHomePage />} />
        </Routes>
      </MemoryRouter>
    );

    const perRun = await screen.findByLabelText("每局事件数");
    expect(perRun).toHaveValue(5);
    expect(screen.getByLabelText("宏观占比")).toHaveValue(20);
    expect(screen.getByLabelText("启用配比")).toBeChecked();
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