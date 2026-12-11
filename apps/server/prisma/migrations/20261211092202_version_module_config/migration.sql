-- CreateTable
CREATE TABLE "version_module_config" (
    "version_id" TEXT NOT NULL,
    "enabled_modules" TEXT[],
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "version_module_config_pkey" PRIMARY KEY ("version_id")
);

-- AddForeignKey
ALTER TABLE "version_module_config" ADD CONSTRAINT "version_module_config_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "sim_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;
