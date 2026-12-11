import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `modules_${stamp}@test.local`;
const VERSION = `modules-test-${stamp}`;

let app: Express;
let prisma: PrismaClient;
let cookie = "";

function cookieOf(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = list.find((item: string) => item.startsWith("token="));
  if (!token) throw new Error("未拿到 Cookie");
  return token.split(";")[0]!;
}

async function setModules(enabledModules: string[]): Promise<request.Response> {
  return request(app).put(`/api/modules/author/${VERSION}`).set("Cookie", cookie).send({ enabledModules });
}

async function startRun(): Promise<string> {
  const res = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: VERSION, roleKey: "CEO" });
  expect(res.status).toBe(201);
  return res.body.runId as string;
}

async function backdate(runId: string, seconds: number): Promise<void> {
  await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - seconds * 1000) } });
}

describeDb("S4.1 模块注册表与赛前开关", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB!;
    process.env.JWT_SECRET = "test-secret-not-for-production";

    const appMod = await import("../app");
    const dbMod = await import("../db");
    const demo = await import("../runs/demo-version");

    app = appMod.createApp();
    prisma = dbMod.prisma;
    await prisma.$connect();

    const config = JSON.parse(JSON.stringify(demo.DEMO_VERSION_CONFIG));
    await prisma.simVersion.upsert({
      where: { id: VERSION },
      update: { status: "published", config },
      create: { id: VERSION, scriptName: "模块测试剧本", status: "published", config }
    });

    for (const event of demo.DEMO_EVENTS) {
      const id = `mt_${event.event_def_id}`;
      const options = (event.options as unknown as Array<Record<string, unknown>>).map((option) => {
        const followUps = option.followUpTriggers as Array<{ event_def_id: string; delay_sec: number }> | undefined;
        return {
          ...option,
          followUpTriggers: followUps?.map((item) => ({ ...item, event_def_id: `mt_${item.event_def_id}` }))
        };
      });
      const data = {
        versionId: VERSION,
        module: event.module,
        kind: event.kind,
        type: event.type,
        narrative: event.narrative,
        selection: event.selection,
        options,
        trigger: event.trigger,
        responseWindowSec: event.responseWindowSec,
        keySource: event.keySource
      };
      await prisma.eventDef.upsert({ where: { id }, update: data, create: { id, ...data } });
    }

    const reg = await request(app).post("/api/auth/register").send({ name: "模块", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("GET /api/modules：四个 active + FIN locked", async () => {
    const res = await request(app).get("/api/modules").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.map((item: { id: string }) => item.id)).toEqual(["MKT", "OPS", "RND", "HR", "FIN"]);
    expect(res.body.find((item: { id: string }) => item.id === "FIN").status).toBe("locked");
    expect(res.body.find((item: { id: string }) => item.id === "FIN").reservedInterfaces.events).toContain("acquisition");

    const anonymous = await request(app).get("/api/modules");
    expect(anonymous.status).toBe(401);
  });

  it("停用 MKT：新局不投递 MKT 事件；恢复后重新出现", async () => {
    expect((await setModules(["OPS", "RND", "HR"])).status).toBe(200);

    const mutedRunId = await startRun();
    await backdate(mutedRunId, 31);
    const muted = await request(app).get(`/api/runs/${mutedRunId}/inbox`).set("Cookie", cookie);
    const mutedIds = muted.body.items.map((item: { event_def_id: string }) => item.event_def_id);
    expect(mutedIds).toEqual(["mt_ev4_supplier", "mt_ev4_blame"]);

    expect((await setModules(["MKT", "OPS", "RND", "HR"])).status).toBe(200);
    const fullRunId = await startRun();
    await backdate(fullRunId, 31);
    const full = await request(app).get(`/api/runs/${fullRunId}/inbox`).set("Cookie", cookie);
    const fullIds = full.body.items.map((item: { event_def_id: string }) => item.event_def_id);
    expect(fullIds).toContain("mt_ev4_budget");
    expect(fullIds).toContain("mt_ev4_crisis");
    expect(fullIds).toHaveLength(4);
  });

  it("复盘沿用开局时的模块开关", async () => {
    expect((await setModules(["OPS", "RND", "HR"])).status).toBe(200);
    const runId = await startRun();
    await backdate(runId, 31);
    await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);

    const replay = await request(app).post(`/api/runs/${runId}/replay`).set("Cookie", cookie);
    expect(replay.status).toBe(201);
    await backdate(replay.body.runId, 31);
    const inbox = await request(app).get(`/api/runs/${replay.body.runId}/inbox`).set("Cookie", cookie);
    expect(inbox.body.items.map((item: { event_def_id: string }) => item.event_def_id)).toEqual([
      "mt_ev4_supplier",
      "mt_ev4_blame"
    ]);
  });

  it("FIN 不能被启用，未知模块 400", async () => {
    expect((await setModules(["MKT", "FIN"])).status).toBe(400);
    expect((await setModules(["XXX"])).status).toBe(400);
    expect((await setModules(["MKT", "OPS", "RND", "HR"])).status).toBe(200);
  });
});