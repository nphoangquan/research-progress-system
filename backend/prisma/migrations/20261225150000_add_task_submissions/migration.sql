-- CreateTable
CREATE TABLE "task_submissions" (
    "id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "content" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_by" TEXT,
    "approved" BOOLEAN,
    "feedback" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by" TEXT,

    CONSTRAINT "task_submissions_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "task_attachments" ADD COLUMN "submission_id" TEXT;

-- CreateIndex
CREATE INDEX "task_submissions_task_id_submitted_at_idx" ON "task_submissions"("task_id", "submitted_at");

-- CreateIndex
CREATE INDEX "task_attachments_submission_id_idx" ON "task_attachments"("submission_id");

-- AddForeignKey
ALTER TABLE "task_submissions" ADD CONSTRAINT "task_submissions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_submissions" ADD CONSTRAINT "task_submissions_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_submissions" ADD CONSTRAINT "task_submissions_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_attachments" ADD CONSTRAINT "task_attachments_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "task_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep the work already handed in: one submission per task, with the files saved at that moment
INSERT INTO "task_submissions" ("id", "task_id", "content", "submitted_at", "submitted_by", "approved", "reviewed_at")
SELECT gen_random_uuid()::text, "id", "submission_content", "submitted_at", "submitted_by",
       CASE "status" WHEN 'REVIEW' THEN NULL WHEN 'COMPLETED' THEN true ELSE false END,
       "completed_at"
FROM "tasks"
WHERE "submitted_at" IS NOT NULL;

UPDATE "task_attachments" a
SET "submission_id" = s."id"
FROM "task_submissions" s
WHERE a."task_id" = s."task_id"
  AND a."description" = 'Tệp nộp bài'
  AND a."created_at" BETWEEN s."submitted_at" - INTERVAL '1 minute' AND s."submitted_at" + INTERVAL '1 minute';
