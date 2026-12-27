-- CreateTable
CREATE TABLE "SumberDana" (
    "id" TEXT NOT NULL,
    "kodeSumberDana" TEXT,
    "namaSumberDana" TEXT NOT NULL,
    "keterangan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SumberDana_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SumberDana_namaSumberDana_key" ON "SumberDana"("namaSumberDana");

-- Seed default Sumber Dana options
INSERT INTO "SumberDana" ("id", "kodeSumberDana", "namaSumberDana", "keterangan", "updatedAt")
VALUES
    ('sd_bok', 'BOK', 'BOK', 'Bantuan Operasional Kesehatan', CURRENT_TIMESTAMP),
    ('sd_pad', 'PAD', 'PAD', 'Pendapatan Asli Daerah', CURRENT_TIMESTAMP),
    ('sd_jkn', 'JKN', 'JKN', 'Jaminan Kesehatan Nasional / Kapitasi', CURRENT_TIMESTAMP),
    ('sd_lainnya', 'LAINNYA', 'Sumber Dana Lainnya', 'Sumber pendanaan lainnya', CURRENT_TIMESTAMP)
ON CONFLICT ("namaSumberDana") DO NOTHING;

-- Import distinct existing values from SubKegiatan if any
INSERT INTO "SumberDana" ("id", "kodeSumberDana", "namaSumberDana", "updatedAt")
SELECT
    'sd_' || md5(trim("sumberDana")),
    NULL,
    trim("sumberDana"),
    CURRENT_TIMESTAMP
FROM "SubKegiatan"
WHERE "sumberDana" IS NOT NULL AND trim("sumberDana") <> ''
GROUP BY trim("sumberDana")
ON CONFLICT ("namaSumberDana") DO NOTHING;
