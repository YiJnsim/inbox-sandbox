import { PrismaClient } from "@prisma/client";

import { DEMO_EVENTS, DEMO_VERSION_CONFIG, DEMO_VERSION_ID } from "../src/runs/demo-version";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  await prisma.simVersion.upsert({
    where: { id: DEMO_VERSION_ID },
    update: { scriptName: "演示剧本 · 消费电子", status: "published", config: DEMO_VERSION_CONFIG },
    create: { id: DEMO_VERSION_ID, scriptName: "演示剧本 · 消费电子", status: "published", config: DEMO_VERSION_CONFIG }
  });

  for (const event of DEMO_EVENTS) {
    const data = {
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
    };

    await prisma.eventDef.upsert({
      where: { id: event.event_def_id },
      update: data,
      create: { id: event.event_def_id, ...data }
    });
  }

  console.log(`[seed] demo-v1 + ${DEMO_EVENTS.length} events ready (keys are PLACEHOLDER, pending SME)`);
}

main()
  .catch((error) => {
    console.error("[seed] failed", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
