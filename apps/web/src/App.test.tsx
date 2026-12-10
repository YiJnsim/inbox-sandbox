import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import App from "./App";

describe("Hello 页（S0.1 验收）", () => {
  it("渲染 Hello 标题与产品名", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: /hello/i })).toBeInTheDocument();
    expect(screen.getByText("收件箱式商业决策沙盘")).toBeInTheDocument();
  });

  it("提供 /api/health 的入口链接", () => {
    render(<App />);

    const link = screen.getByRole("link", { name: /健康检查/ });
    expect(link).toHaveAttribute("href", "/api/health");
  });
});
