-- CreateTable
CREATE TABLE "playback_lease" (
    "userId" TEXT NOT NULL,
    "playbackToken" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "playback_lease_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "playback_lease" ADD CONSTRAINT "playback_lease_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
