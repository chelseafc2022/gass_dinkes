-- CreateTable
CREATE TABLE "KegiatanBidang" (
    "id" TEXT NOT NULL,
    "kegiatanId" TEXT NOT NULL,
    "bidangId" TEXT NOT NULL,

    CONSTRAINT "KegiatanBidang_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KegiatanBidang_kegiatanId_bidangId_key" ON "KegiatanBidang"("kegiatanId", "bidangId");

-- AddForeignKey
ALTER TABLE "KegiatanBidang" ADD CONSTRAINT "KegiatanBidang_kegiatanId_fkey" FOREIGN KEY ("kegiatanId") REFERENCES "Kegiatan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KegiatanBidang" ADD CONSTRAINT "KegiatanBidang_bidangId_fkey" FOREIGN KEY ("bidangId") REFERENCES "PenanggungJawab"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data migration: backfill KegiatanBidang from existing Kegiatan.bidangId
INSERT INTO "KegiatanBidang" ("id", "kegiatanId", "bidangId")
SELECT 'kb_' || substr(md5("id" || "bidangId"), 1, 22), "id", "bidangId"
FROM "Kegiatan"
WHERE "bidangId" IS NOT NULL
ON CONFLICT ("kegiatanId", "bidangId") DO NOTHING;
