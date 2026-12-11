import type { PrismaClient } from "@prisma/client";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB ? describe : describe.skip;

const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const password = "Passw0rd!123";
const email = `mixf_${stamp}@test.local`;
const VERSION = `mixf-test-${stamp}`;
const PREFIX = `mf${stamp}_`;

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

async function backdate(runId: string, seconds: number) {
  await prisma.run.update({ where: { id: runId }, data: { startedAt: new Date(Date.now() - seconds * 1000) } });
}

async function inboxIds(runId: string, seconds: number): Promise<string[]> {
  await backdate(runId, seconds);
  const res = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
  return res.body.items.map((item: { event_def_id: string }) => item.event_def_id);
}

describeDb("S4.4.1 配比冻结与可复现", () => {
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
      data: { id: VERSION, scriptName: "配比冻结", status: "published", config: demo.DEMO_VERSION_CONFIG }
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

    const reg = await request(app).post("/api/auth/register").send({ name: "冻结", email, password });
    cookie = cookieOf(reg);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("教师改配比不串改已开对局（计划在开局冻结）", async () => {
    expect((await setMix({ enabled: true, eventsPerRun: 5, macroShare: 0.2 })).status).toBe(200);
    const oldRun = await startRun();
    const oldIds = await inboxIds(oldRun, 31);
    expect(oldIds).toContain(`${PREFIX}ev4_crisis`);

    expect((await setMix({ enabled: true, eventsPerRun: 5, macroShare: 0 })).status).toBe(200);
    const newRun = await startRun();
    const newIds = await inboxIds(newRun, 31);
    expect(newIds).not.toContain(`${PREFIX}ev4_crisis`);

    const oldAgain = await inboxIds(oldRun, 31);
    expect(oldAgain).toContain(`${PREFIX}ev4_crisis`);
    expect(oldAgain).toEqual(oldIds);
  });

  it("同种子复盘：完整投递序列（事件 + 送达时刻 + 顺序）一致", async () => {
    expect((await setMix({ enabled: true, eventsPerRun: 5, macroShare: 0.2 })).status).toBe(200);
    const runId = await startRun();
    await backdate(runId, 121);
    const base = await request(app).get(`/api/runs/${runId}/inbox`).set("Cookie", cookie);
    const baseSeq = base.body.items.map((item: { event_def_id: string; deliverySeq: number; deliveredAtMs: number }) => [
      item.event_def_id,
      item.deliverySeq,
      item.deliveredAtMs
    ]);

    const replay = await request(app).post(`/api/runs/${runId}/replay`).set("Cookie", cookie);
    expect(replay.status).toBe(201);
    await backdate(replay.body.runId, 121);
    const replayInbox = await request(app).get(`/api/runs/${replay.body.runId}/inbox`).set("Cookie", cookie);
    const replaySeq = replayInbox.body.items.map(
      (item: { event_def_id: string; deliverySeq: number; deliveredAtMs: number }) => [
        item.event_def_id,
        item.deliverySeq,
        item.deliveredAtMs
      ]
    );

    expect(replaySeq).toEqual(baseSeq);

    const planEvent = await prisma.runEvent.findFirst({ where: { runId, kind: "mix_plan" } });
    expect(planEvent).toBeTruthy();
    expect((planEvent!.payload as { ids: string[] }).ids.length).toBeGreaterThan(0);
  });
});