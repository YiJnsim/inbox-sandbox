import { PrismaClient } from "@prisma/client";

import { DEMO_EVENT, DEMO_VERSION_CONFIG, DEMO_VERSION_ID } from "../src/runs/demo-version";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  await prisma.simVersion.upsert({
    where: { id: DEMO_VERSION_ID },
    update: { scriptName: "演示剧本 · 消费电子", status: "published", config: DEMO_VERSION_CONFIG },
    create: { id: DEMO_VERSION_ID, scriptName: "演示剧本 · 消费电子", status: "published", config: DEMO_VERSION_CONFIG }
  });

  await prisma.eventDef.upsert({
    where: { id: DEMO_EVENT.event_def_id },
    update: {
      versionId: DEMO_VERSION_ID,
      module: DEMO_EVENT.module,
      kind: DEMO_EVENT.kind,
      type: DEMO_EVENT.type,
      narrative: DEMO_EVENT.narrative,
      selection: DEMO_EVENT.selection,
      options: DEMO_EVENT.options,
      responseWindowSec: DEMO_EVENT.responseWindowSec,
      keySource: DEMO_EVENT.keySource
    },
    create: {
      id: DEMO_EVENT.event_def_id,
      versionId: DEMO_VERSION_ID,
      module: DEMO_EVENT.module,
      kind: DEMO_EVENT.kind,
      type: DEMO_EVENT.type,
      narrative: DEMO_EVENT.narrative,
      selection: DEMO_EVENT.selection,
      options: DEMO_EVENT.options,
      responseWindowSec: DEMO_EVENT.responseWindowSec,
      keySource: DEMO_EVENT.keySource
    }
  });

  console.log("[seed] demo-v1 + demo event ready (keys are PLACEHOLDER, pending SME)");
}

main()
  .catch((error) => {
    console.error("[seed] failed", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
