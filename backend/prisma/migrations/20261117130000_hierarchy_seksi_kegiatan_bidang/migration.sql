-- AlterTable
ALTER TABLE "Kegiatan" ADD COLUMN     "bidangId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "seksiId" TEXT;

-- CreateTable
CREATE TABLE "Seksi" (
    "id" TEXT NOT NULL,
    "bidangId" TEXT NOT NULL,
    "kodeSeksi" TEXT,
    "namaSeksi" TEXT NOT NULL,
    "kepalaSeksi" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Seksi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubKegiatanSeksi" (
    "id" TEXT NOT NULL,
    "subKegiatanId" TEXT NOT NULL,
    "seksiId" TEXT NOT NULL,

    CONSTRAINT "SubKegiatanSeksi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndikatorSeksi" (
    "id" TEXT NOT NULL,
    "indikatorId" TEXT NOT NULL,
    "seksiId" TEXT NOT NULL,

    CONSTRAINT "IndikatorSeksi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubKegiatanSeksi_subKegiatanId_seksiId_key" ON "SubKegiatanSeksi"("subKegiatanId", "seksiId");

-- CreateIndex
CREATE UNIQUE INDEX "IndikatorSeksi_indikatorId_seksiId_key" ON "IndikatorSeksi"("indikatorId", "seksiId");

-- AddForeignKey
ALTER TABLE "Kegiatan" ADD CONSTRAINT "Kegiatan_bidangId_fkey" FOREIGN KEY ("bidangId") REFERENCES "PenanggungJawab"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Seksi" ADD CONSTRAINT "Seksi_bidangId_fkey" FOREIGN KEY ("bidangId") REFERENCES "PenanggungJawab"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubKegiatanSeksi" ADD CONSTRAINT "SubKegiatanSeksi_subKegiatanId_fkey" FOREIGN KEY ("subKegiatanId") REFERENCES "SubKegiatan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubKegiatanSeksi" ADD CONSTRAINT "SubKegiatanSeksi_seksiId_fkey" FOREIGN KEY ("seksiId") REFERENCES "Seksi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndikatorSeksi" ADD CONSTRAINT "IndikatorSeksi_indikatorId_fkey" FOREIGN KEY ("indikatorId") REFERENCES "Indikator"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndikatorSeksi" ADD CONSTRAINT "IndikatorSeksi_seksiId_fkey" FOREIGN KEY ("seksiId") REFERENCES "Seksi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_seksiId_fkey" FOREIGN KEY ("seksiId") REFERENCES "Seksi"("id") ON DELETE SET NULL ON UPDATE CASCADE;
