-- AlterTable
ALTER TABLE "run" ADD COLUMN     "input_seq" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "event_def" (
    "id" VARCHAR(128) NOT NULL,
    "version_id" VARCHAR(128) NOT NULL,
    "module" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "narrative" JSONB NOT NULL,
    "selection" JSONB NOT NULL,
    "options" JSONB NOT NULL,
    "response_window_sec" INTEGER NOT NULL,
    "key_source" TEXT NOT NULL DEFAULT 'placeholder-pending-sme',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_def_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "event_def_id" VARCHAR(128) NOT NULL,
    "delivery_seq" INTEGER NOT NULL,
    "delivered_at_ms" INTEGER NOT NULL,
    "deadline_at_ms" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "input_seq" INTEGER NOT NULL,
    "interaction" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,
    "accepted_at_ms" INTEGER NOT NULL,
    "scored_latency_ms" INTEGER NOT NULL,
    "key_raw" DOUBLE PRECISION NOT NULL,
    "key_score" DOUBLE PRECISION NOT NULL,
    "time_score" DOUBLE PRECISION NOT NULL,
    "client_latency_ms" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_key" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "payload_hash" VARCHAR(64) NOT NULL,
    "decision_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_key_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_run_id_delivery_seq_key" ON "delivery"("run_id", "delivery_seq");

-- CreateIndex
CREATE UNIQUE INDEX "decision_delivery_id_key" ON "decision"("delivery_id");

-- CreateIndex
CREATE UNIQUE INDEX "decision_run_id_input_seq_key" ON "decision"("run_id", "input_seq");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_key_decision_id_key" ON "idempotency_key"("decision_id");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_key_run_id_key_key" ON "idempotency_key"("run_id", "key");

-- AddForeignKey
ALTER TABLE "event_def" ADD CONSTRAINT "event_def_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "sim_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_event_def_id_fkey" FOREIGN KEY ("event_def_id") REFERENCES "event_def"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision" ADD CONSTRAINT "decision_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision" ADD CONSTRAINT "decision_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_key" ADD CONSTRAINT "idempotency_key_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_key" ADD CONSTRAINT "idempotency_key_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "decision"("id") ON DELETE CASCADE ON UPDATE CASCADE;
