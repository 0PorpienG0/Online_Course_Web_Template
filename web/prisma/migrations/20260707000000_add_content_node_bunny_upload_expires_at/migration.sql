-- AlterTable
ALTER TABLE "content_node" ADD COLUMN     "bunnyUploadExpiresAt" TIMESTAMP(3);

-- Backfill: existing rows stuck mid-upload have no recorded deadline. Setting it
-- to NOW() lets the expiry floor treat them as already past-deadline, so a stale
-- "uploading" row that will never finish is flipped to "errored" (Re-upload) on
-- the next poll/reconcile instead of being orphaned forever. A row that IS still
-- genuinely uploading will read code 4/finished from Bunny and pass through
-- untouched (the floor only fires while Bunny still reports "uploading").
UPDATE "content_node" SET "bunnyUploadExpiresAt" = NOW() WHERE "bunnyStatus" = 'uploading';
