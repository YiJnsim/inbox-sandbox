import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";

describe("GET /api/health（S0.1 验收）", () => {
  it("返回 200 且 body 恰好为 {ok:true}", async () => {
    const res = await request(createApp()).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body).toEqual({ ok: true });
    expect(Object.keys(res.body)).toHaveLength(1);
  });

  it("未知 /api 路径返回 404，不会被前端页面兜底吞掉", async () => {
    const res = await request(createApp()).get("/api/not-exist");
    expect(res.status).toBe(404);
  });
});
