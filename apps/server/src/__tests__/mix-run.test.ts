import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `mix_${stamp}@test.local`;
const VERSION = `mix-test-${stamp}`;
const PREFIX = `mx${stamp}_`;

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

async function setMix(mix: unknown) {
  return request(app).put(`/api/modules/author/${VERSION}`).set("Cookie", cookie).send({ eventMix: mix });
}

async function startRun(): Promise<string> {
  const res = await request(app).post("/api/runs").set("Cookie", cookie).send({ versionId: VERSION, roleKey: "CEO" });
  expect(res.status).toBe(201);
  return res.body.runId as string;
}

async function idsAt(runId: string, seconds: number): Promise<string[]> {
  await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - seconds * 1000) } });
  const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
  return inbox.body.items.map((item: { event_def_id: string }) => item.event_def_id);
}

describeDb("S4.4 配比落地：0% 不出危机，20% 出危机", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB!;
    process.env.JWT_SECRET = "test-secret-not-for-production";

    const appMod = await import("../app");
    const dbMod = await import("../db");
    const demo = await import("../runs/demo-version");

    app = appMod.createApp();
    prisma = dbMod.prisma;
    await prisma.$connect();

    await prisma.simVersion.create({
      data: { id: VERSION, scriptName: "配比测试", status: "published", config: demo.DEMO_VERSION_CONFIG }
    });
    for (const event of demo.DEMO_EVENTS) {
      const id = `${PREFIX}${event.event_def_id}`;
      const options = (event.options as unknown as Array<Record<string, unknown>>).map((option) => {
        const followUps = option.followUpTriggers as Array<{ event_def_id: string; delay_sec: number }> | undefined;
        return {
          ...option,
          followUpTriggers: followUps?.map((item) => ({ ...item, event_def_id: `${PREFIX}${item.event_def_id}` }))
        };
      });
      await prisma.eventDef.create({
        data: {
          id,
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
        }
      });
    }

    const reg = await request(app).post("/api/auth/register").send({ name: "配比", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("0%：31 秒只有内部事件，无危机", async () => {
    expect((await setMix({ enabled: true, eventsPerRun: 5, macroShare: 0 })).status).toBe(200);
    const runId = await startRun();
    const ids = await idsAt(runId, 31);
    expect(ids).toEqual([`${PREFIX}ev4_budget`, `${PREFIX}ev4_supplier`, `${PREFIX}ev4_blame`]);
  });

  it("20%：31 秒内出现危机；40% 时宏观事件也入选", async () => {
    expect((await setMix({ enabled: true, eventsPerRun: 5, macroShare: 0.2 })).status).toBe(200);
    const runId = await startRun();
    const ids = await idsAt(runId, 31);
    expect(ids).toContain(`${PREFIX}ev4_crisis`);

    expect((await setMix({ enabled: true, eventsPerRun: 5, macroShare: 0.4 })).status).toBe(200);
    const runId2 = await startRun();
    const ids2 = await idsAt(runId2, 61);
    expect(ids2).toContain(`${PREFIX}ev4_crisis`);
    expect(ids2).toContain(`${PREFIX}ev4_macro`);
  });

  it("宏观事件可正常作答（不再 500）", async () => {
    expect((await setMix({ enabled: true, eventsPerRun: 5, macroShare: 0.4 })).status).toBe(200);
    const runId = await startRun();
    await idsAt(runId, 61);
    const inbox = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const macro = inbox.body.items.find((item: { event_def_id: string }) => item.event_def_id === `${PREFIX}ev4_macro`);
    expect(macro).toBeTruthy();

    const res = await request(app)
      .post(`/api/runs/${runId}/decisions`)
      .set("Cookie", cookie)
      .set("Idempotency-Key", `macro-${runId}`)
      .send({ delivery_id: macro.delivery_id, interaction: "single", optionId: "stock_up" });
    expect(res.status).toBe(200);
    expect(res.body.newState.business.BudgetPool).toBe(940);
  });

  it("关闭配比：不抽样，危机照常按季度模板投递", async () => {
    expect((await setMix({ enabled: false, eventsPerRun: 5, macroShare: 0.2 })).status).toBe(200);
    const runId = await startRun();
    const ids = await idsAt(runId, 31);
    expect(ids).toEqual([
      `${PREFIX}ev4_budget`,
      `${PREFIX}ev4_supplier`,
      `${PREFIX}ev4_blame`,
      `${PREFIX}ev4_crisis`
    ]);
  });
});