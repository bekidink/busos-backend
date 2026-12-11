-- CreateEnum
CREATE TYPE "import_status" AS ENUM ('PREVIEW', 'COMMITTED', 'DISCARDED');

-- CreateTable
CREATE TABLE "import_jobs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "import_type" TEXT NOT NULL,
    "status" "import_status" NOT NULL DEFAULT 'PREVIEW',
    "raw_file_name" TEXT NOT NULL,
    "total_rows" INTEGER NOT NULL,
    "valid_rows" INTEGER NOT NULL,
    "invalid_rows" INTEGER NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committed_at" TIMESTAMPTZ(3),

    CONSTRAINT "import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_row_results" (
    "id" UUID NOT NULL,
    "import_job_id" UUID NOT NULL,
    "row_number" INTEGER NOT NULL,
    "raw_data" JSONB NOT NULL,
    "is_valid" BOOLEAN NOT NULL,
    "validation_errors" JSONB,
    "will_create" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "import_row_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "import_jobs_tenant_id_idx" ON "import_jobs"("tenant_id");

-- CreateIndex
CREATE INDEX "import_jobs_tenant_id_status_idx" ON "import_jobs"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "import_row_results_import_job_id_idx" ON "import_row_results"("import_job_id");

-- CreateIndex
CREATE INDEX "import_row_results_import_job_id_row_number_idx" ON "import_row_results"("import_job_id", "row_number");

-- CreateIndex
CREATE INDEX "import_row_results_import_job_id_is_valid_idx" ON "import_row_results"("import_job_id", "is_valid");

-- AddForeignKey
ALTER TABLE "import_row_results" ADD CONSTRAINT "import_row_results_import_job_id_fkey" FOREIGN KEY ("import_job_id") REFERENCES "import_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
