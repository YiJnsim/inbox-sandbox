-- CreateTable
CREATE TABLE "scheduled_trigger" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "event_def_id" VARCHAR(128) NOT NULL,
    "due_at_ms" INTEGER NOT NULL,
    "source_delivery_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scheduled_trigger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "scheduled_trigger_run_id_source_delivery_id_event_def_id_key" ON "scheduled_trigger"("run_id", "source_delivery_id", "event_def_id");

-- AddForeignKey
ALTER TABLE "scheduled_trigger" ADD CONSTRAINT "scheduled_trigger_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_trigger" ADD CONSTRAINT "scheduled_trigger_event_def_id_fkey" FOREIGN KEY ("event_def_id") REFERENCES "event_def"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
