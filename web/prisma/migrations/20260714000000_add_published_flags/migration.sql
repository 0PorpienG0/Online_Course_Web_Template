-- F11 publish/draft flags.
--
-- Course.published is the master privacy boundary. New courses are born draft
-- (default false), but every EXISTING course must stay visible to already-enrolled
-- students, so backfill them to true (deploy-safe: add column with default, then
-- backfill existing rows), mirroring the slug migration's step-2 backfill.
ALTER TABLE "course" ADD COLUMN     "published" BOOLEAN NOT NULL DEFAULT false;
UPDATE "course" SET "published" = true;

-- ContentNode.published is per-lesson release control WITHIN a live course. Lessons
-- publish by default (true), so the ADD COLUMN default already leaves every existing
-- lesson visible; no separate backfill is needed.
ALTER TABLE "content_node" ADD COLUMN     "published" BOOLEAN NOT NULL DEFAULT true;
