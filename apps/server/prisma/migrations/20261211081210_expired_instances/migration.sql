-- CreateTable
CREATE TABLE "expired_instance" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "key_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "time_score" DOUBLE PRECISION NOT NULL,
    "expired_at_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expired_instance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "expired_instance_delivery_id_key" ON "expired_instance"("delivery_id");

-- AddForeignKey
ALTER TABLE "expired_instance" ADD CONSTRAINT "expired_instance_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "run"("id") ON DELETE CASCADE ON UPDATE CASCADE;
