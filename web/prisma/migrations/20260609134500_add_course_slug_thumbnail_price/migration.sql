-- LE-3: deploy-safe three-step add of Course.slug (NOT NULL + UNIQUE) on an
-- already-populated table. Add nullable -> backfill existing rows -> enforce
-- NOT NULL -> add the unique index. A naive `ADD COLUMN slug TEXT NOT NULL`
-- would fail on any DB that already has course rows (the silent deploy landmine
-- LE-3 closes). thumbnailUrl / priceTHB are nullable, so they add cleanly.

-- 1. Add the new columns. slug starts nullable so existing rows survive the add.
ALTER TABLE "course" ADD COLUMN "slug" TEXT;
ALTER TABLE "course" ADD COLUMN "thumbnailUrl" TEXT;
ALTER TABLE "course" ADD COLUMN "priceTHB" INTEGER;

-- 2. Backfill a unique slug for every pre-existing row (falls back to the id,
--    which is already unique). The seed overwrites these with clean slugs.
UPDATE "course" SET "slug" = "id" WHERE "slug" IS NULL;

-- 3. Now that no NULLs remain, enforce the constraint and add the unique index.
ALTER TABLE "course" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "course_slug_key" ON "course"("slug");
