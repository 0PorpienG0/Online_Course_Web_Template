-- CreateTable
CREATE TABLE "chapter" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "startSeconds" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chapter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chapter_lessonId_idx" ON "chapter"("lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "chapter_lessonId_startSeconds_key" ON "chapter"("lessonId", "startSeconds");

-- AddForeignKey
ALTER TABLE "chapter" ADD CONSTRAINT "chapter_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "content_node"("id") ON DELETE CASCADE ON UPDATE CASCADE;
