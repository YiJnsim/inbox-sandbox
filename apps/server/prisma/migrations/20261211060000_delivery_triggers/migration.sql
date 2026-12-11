-- AlterTable
ALTER TABLE "event_def" ADD COLUMN IF NOT EXISTS "trigger" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "delivery_run_id_event_def_id_key" ON "delivery"("run_id", "event_def_id");
