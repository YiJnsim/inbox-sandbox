import { PrismaClient } from "@prisma/client";

import { DEMO_VERSION_CONFIG, DEMO_VERSION_ID } from "../src/runs/demo-version";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  await prisma.simVersion.upsert({
    where: { id: DEMO_VERSION_ID },
    update: { scriptName: "演示剧本 · 消费电子", status: "published", config: DEMO_VERSION_CONFIG },
    create: { id: DEMO_VERSION_ID, scriptName: "演示剧本 · 消费电子", status: "published", config: DEMO_VERSION_CONFIG }
  });
  console.log("[seed] demo-v1 ready");
}

main()
  .catch((error) => {
    console.error("[seed] failed", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
