import { PrismaClient } from "@prisma/client";

import { DEMO_EVENTS, DEMO_VERSION_CONFIG, DEMO_VERSION_ID } from "../src/runs/demo-version";

const prisma = new PrismaClient();

/**
 * 发布语义：已发布版本是冻结快照。
 * 种子只在版本不存在时创建；已存在则原样跳过，绝不改写配置或事件（版本冻结）。
 * 需要发布新内容时，提升 DEMO_VERSION_ID（如 demo-v3）并作为新版本写入。
 */
async function main(): Promise<void> {
  const existing = await prisma.simVersion.findUnique({ where: { id: DEMO_VERSION_ID } });
  if (existing) {
    console.log(`[seed] ${DEMO_VERSION_ID} already published, skip (frozen)`);
    return;
  }

  await prisma.simVersion.create({
    data: {
      id: DEMO_VERSION_ID,
      scriptName: "演示剧本 · 消费电子",
      status: "published",
      config: DEMO_VERSION_CONFIG
    }
  });

  for (const event of DEMO_EVENTS) {
    await prisma.eventDef.create({
      data: {
        id: event.event_def_id,
        versionId: DEMO_VERSION_ID,
        module: event.module,
        kind: event.kind,
        type: event.type,
        narrative: event.narrative,
        selection: event.selection,
        options: event.options,
        trigger: event.trigger,
        responseWindowSec: event.responseWindowSec,
        keySource: event.keySource
      }
    });
  }

  console.log(`[seed] ${DEMO_VERSION_ID} published with ${DEMO_EVENTS.length} events (frozen)`);
}

main()
  .catch((error) => {
    console.error("[seed] failed", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
