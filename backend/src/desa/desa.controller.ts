import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Put,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import { CurrentUser, Menu } from "../auth/security";
import type { Actor } from "../common/policy";

const MONTH_FIELDS = [
  "capaianJan",
  "capaianFeb",
  "capaianMar",
  "capaianApr",
  "capaianMei",
  "capaianJun",
  "capaianJul",
  "capaianAgs",
  "capaianSep",
  "capaianOkt",
  "capaianNov",
  "capaianDes",
] as const;

type MonthField = (typeof MONTH_FIELDS)[number];

const saveDesaSchema = z.object({
  bulan: z.number().int().min(1).max(12),
  items: z
    .array(
      z.object({
        desaId: z.string().min(1),
        targetDesa: z.number().finite().min(0).optional(),
        nilai: z.number().finite().min(0),
      }),
    )
    .max(200),
});

@Controller()
export class DesaController {
  constructor(private db: PrismaService) {}

  private async getDesaForFaskes(faskesId: string, kecamatanId: string) {
    return this.db.desa.findMany({
      where: {
        OR: [{ faskesId }, { kecamatanId, faskesId: null }],
      },
      orderBy: [{ namaDesa: "asc" }],
      select: {
        id: true,
        kodeDesa: true,
        namaDesa: true,
        isKelurahan: true,
        kecamatanId: true,
        faskesId: true,
      },
    });
  }

  @Get("desa")
  async listDesa(
    @CurrentUser() u: Actor,
    @Query("kecamatanId") kecamatanId?: string,
    @Query("faskesId") faskesId?: string,
  ) {
    const where: any = {};
    if (u.role === "OPERATOR_PUSKESMAS") {
      if (!u.faskesId) return [];
      const fk = await this.db.faskes.findUnique({
        where: { id: u.faskesId },
        select: { id: true, kecamatanId: true, jenisFaskes: true },
      });
      if (!fk || fk.jenisFaskes !== "PUSKESMAS") return [];
      where.OR = [
        { faskesId: fk.id },
        { kecamatanId: fk.kecamatanId, faskesId: null },
      ];
    } else {
      if (kecamatanId && kecamatanId !== "ALL") where.kecamatanId = kecamatanId;
      if (faskesId && faskesId !== "ALL") where.faskesId = faskesId;
    }

    return this.db.desa.findMany({
      where,
      orderBy: [{ kecamatan: { namaKecamatan: "asc" } }, { namaDesa: "asc" }],
      include: {
        kecamatan: { select: { id: true, namaKecamatan: true } },
        faskes: { select: { id: true, namaFaskes: true } },
      },
    });
  }

  @Menu("capaian_kinerja")
  @Get("capaian/kinerja/:capaianId/desa")
  async getCapaianDesa(
    @CurrentUser() u: Actor,
    @Param("capaianId") capaianId: string,
  ) {
    const capaian = await this.db.capaianKinerja.findUnique({
      where: { id: capaianId },
      include: {
        faskes: {
          select: {
            id: true,
            namaFaskes: true,
            jenisFaskes: true,
            kecamatanId: true,
            kecamatan: { select: { namaKecamatan: true } },
          },
        },
        indikator: {
          select: {
            id: true,
            namaIndikator: true,
            kategoriIndikator: true,
            satuan: { select: { namaSatuan: true, simbol: true } },
          },
        },
      },
    });
    if (!capaian) throw new NotFoundException("Data capaian tidak ditemukan.");
    if (capaian.faskes.jenisFaskes !== "PUSKESMAS") {
      throw new BadRequestException(
        "Rincian capaian per desa hanya berlaku untuk fasilitas jenis PUSKESMAS.",
      );
    }
    if (u.role === "OPERATOR_PUSKESMAS" && u.faskesId !== capaian.faskesId) {
      throw new ForbiddenException("Anda tidak memiliki akses ke Puskesmas ini.");
    }

    const [desaList, rows] = await Promise.all([
      this.getDesaForFaskes(capaian.faskesId, capaian.faskes.kecamatanId),
      this.db.capaianKinerjaDesa.findMany({
        where: { capaianId },
      }),
    ]);

    const rowMap = new Map(rows.map((r) => [r.desaId, r]));

    const items = desaList.map((d) => {
      const r = rowMap.get(d.id);
      const bulanValues = {
        capaianJan: r?.capaianJan ?? 0,
        capaianFeb: r?.capaianFeb ?? 0,
        capaianMar: r?.capaianMar ?? 0,
        capaianApr: r?.capaianApr ?? 0,
        capaianMei: r?.capaianMei ?? 0,
        capaianJun: r?.capaianJun ?? 0,
        capaianJul: r?.capaianJul ?? 0,
        capaianAgs: r?.capaianAgs ?? 0,
        capaianSep: r?.capaianSep ?? 0,
        capaianOkt: r?.capaianOkt ?? 0,
        capaianNov: r?.capaianNov ?? 0,
        capaianDes: r?.capaianDes ?? 0,
      };
      const totalTahunan = MONTH_FIELDS.reduce(
        (acc, key) => acc + Number(bulanValues[key] || 0),
        0,
      );
      return {
        desaId: d.id,
        kodeDesa: d.kodeDesa,
        namaDesa: d.namaDesa,
        isKelurahan: d.isKelurahan,
        targetDesa: r?.targetDesa ?? 0,
        ...bulanValues,
        totalTahunan,
      };
    });

    return {
      capaian: {
        id: capaian.id,
        tahun: capaian.tahun,
        targetKinerja: capaian.targetKinerja,
        faskesId: capaian.faskesId,
        namaFaskes: capaian.faskes.namaFaskes,
        namaKecamatan: capaian.faskes.kecamatan.namaKecamatan,
        indikator: capaian.indikator,
        hasDesaBreakdown: rows.length > 0,
      },
      items,
    };
  }

  @Menu("capaian_kinerja")
  @Put("capaian/kinerja/:capaianId/desa")
  async saveCapaianDesa(
    @CurrentUser() u: Actor,
    @Param("capaianId") capaianId: string,
    @Body() body: unknown,
  ) {
    const parsed = saveDesaSchema.parse(body);
    if (!["ADMIN_DINKES", "OPERATOR_PUSKESMAS", "AKUN_BIDANG", "AKUN_SEKSI"].includes(u.role)) {
      throw new ForbiddenException("Peran Anda tidak diizinkan mengubah capaian desa.");
    }

    const capaian = await this.db.capaianKinerja.findUnique({
      where: { id: capaianId },
      include: {
        faskes: {
          select: { id: true, jenisFaskes: true, kecamatanId: true },
        },
      },
    });
    if (!capaian) throw new NotFoundException("Data capaian tidak ditemukan.");
    if (capaian.faskes.jenisFaskes !== "PUSKESMAS") {
      throw new BadRequestException(
        "Input capaian per desa hanya berlaku untuk Puskesmas.",
      );
    }
    if (u.role === "OPERATOR_PUSKESMAS" && u.faskesId !== capaian.faskesId) {
      throw new ForbiddenException("Anda tidak memiliki akses ke Puskesmas ini.");
    }

    const allowedDesa = await this.getDesaForFaskes(
      capaian.faskesId,
      capaian.faskes.kecamatanId,
    );
    const allowedIds = new Set(allowedDesa.map((d) => d.id));
    const validItems = parsed.items.filter((i) => allowedIds.has(i.desaId));

    const monthKey: MonthField = MONTH_FIELDS[parsed.bulan - 1];

    const result = await this.db.$transaction(async (tx) => {
      for (const item of validItems) {
        const updateData: any = { [monthKey]: item.nilai };
        const createData: any = {
          capaianId,
          desaId: item.desaId,
          targetDesa: item.targetDesa ?? 0,
          [monthKey]: item.nilai,
        };
        if (typeof item.targetDesa === "number") {
          updateData.targetDesa = item.targetDesa;
        }
        await tx.capaianKinerjaDesa.upsert({
          where: { capaianId_desaId: { capaianId, desaId: item.desaId } },
          create: createData,
          update: updateData,
        });
      }

      const agg = await tx.capaianKinerjaDesa.aggregate({
        where: { capaianId },
        _sum: { [monthKey]: true } as any,
      });
      const totalBulan = Number((agg._sum as any)?.[monthKey] ?? 0);

      await tx.capaianKinerja.update({
        where: { id: capaianId },
        data: { [monthKey]: totalBulan },
      });

      return { totalBulan, updatedCount: validItems.length };
    });

    return {
      ok: true,
      bulan: parsed.bulan,
      monthKey,
      ...result,
    };
  }

  @Get("reports/peta-desa")
  async petaDesa(
    @CurrentUser() u: Actor,
    @Query("tahun") tahunRaw?: string,
    @Query("indikatorId") indikatorId?: string,
    @Query("bulan") bulanRaw?: string,
    @Query("kecamatanId") kecamatanId?: string,
    @Query("faskesId") faskesId?: string,
  ) {
    const tahun = Number(tahunRaw) || new Date().getFullYear();
    const bulan = Math.max(0, Math.min(12, Number(bulanRaw) || 0)); // 0 = akumulasi Jan-Des

    const desaWhere: any = {};
    if (u.role === "OPERATOR_PUSKESMAS") {
      if (!u.faskesId) {
        return {
          tahun,
          bulan,
          indikatorId: indikatorId || null,
          summary: { totalDesa: 0, terinput: 0, hijau: 0, kuning: 0, merah: 0, belum: 0, totalRealisasi: 0, totalTarget: 0 },
          data: [],
        };
      }
      const fk = await this.db.faskes.findUnique({
        where: { id: u.faskesId },
        select: { id: true, kecamatanId: true },
      });
      if (fk) {
        desaWhere.OR = [
          { faskesId: fk.id },
          { kecamatanId: fk.kecamatanId, faskesId: null },
        ];
      }
    } else {
      if (kecamatanId && kecamatanId !== "ALL") desaWhere.kecamatanId = kecamatanId;
      if (faskesId && faskesId !== "ALL") desaWhere.faskesId = faskesId;
    }

    // Indicators that actually have CapaianKinerja records in the selected year
    const capaianInYear = await this.db.capaianKinerja.findMany({
      where: {
        tahun,
        ...(u.role === "OPERATOR_PUSKESMAS" && u.faskesId
          ? { faskesId: u.faskesId }
          : faskesId && faskesId !== "ALL"
            ? { faskesId }
            : {}),
      },
      select: {
        indikator: {
          select: {
            id: true,
            namaIndikator: true,
            kategoriIndikator: true,
          },
        },
      },
      distinct: ["indikatorId"],
    });
    const availableIndikators = capaianInYear
      .map((c) => c.indikator)
      .sort((a, b) => a.namaIndikator.localeCompare(b.namaIndikator, "id"));

    // Resolve default indicator strictly from indicators that exist in this year
    let targetIndikatorId =
      indikatorId &&
      indikatorId !== "ALL" &&
      availableIndikators.some((i) => i.id === indikatorId)
        ? indikatorId
        : undefined;
    if (!targetIndikatorId && availableIndikators.length > 0) {
      const spmInd = availableIndikators.find(
        (i) => i.kategoriIndikator === "SPM",
      );
      targetIndikatorId = (spmInd ?? availableIndikators[0]).id;
    }

    const [desaList, desaRows] = await Promise.all([
      this.db.desa.findMany({
        where: desaWhere,
        include: {
          kecamatan: { select: { id: true, namaKecamatan: true } },
          faskes: { select: { id: true, namaFaskes: true } },
        },
        orderBy: [{ kecamatan: { namaKecamatan: "asc" } }, { namaDesa: "asc" }],
      }),
      targetIndikatorId
        ? this.db.capaianKinerjaDesa.findMany({
            where: {
              capaian: {
                tahun,
                indikatorId: targetIndikatorId,
              },
            },
            include: {
              capaian: {
                select: { faskesId: true, targetKinerja: true },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const aggByDesa = new Map<
      string,
      { realisasi: number; target: number; hasInput: boolean; bulanan: number[] }
    >();
    for (const r of desaRows) {
      const bulanan = MONTH_FIELDS.map((k) => Number(r[k] || 0));
      const val =
        bulan > 0
          ? bulanan[bulan - 1]
          : bulanan.reduce((a, b) => a + b, 0);
      const prev = aggByDesa.get(r.desaId) ?? {
        realisasi: 0,
        target: 0,
        hasInput: false,
        bulanan: new Array(12).fill(0),
      };
      prev.realisasi += val;
      prev.target += Number(r.targetDesa || 0);
      prev.hasInput = prev.hasInput || val > 0 || Number(r.targetDesa || 0) > 0;
      for (let i = 0; i < 12; i++) prev.bulanan[i] += bulanan[i];
      aggByDesa.set(r.desaId, prev);
    }

    let terinput = 0;
    let hijau = 0;
    let kuning = 0;
    let merah = 0;
    let belum = 0;
    let totalRealisasi = 0;
    let totalTarget = 0;

    const data = desaList.map((d) => {
      const a = aggByDesa.get(d.id);
      const realisasi = a?.realisasi ?? 0;
      const target = a?.target ?? 0;
      const hasInput = !!a?.hasInput && realisasi > 0;
      const persen = target > 0 ? Math.round((realisasi / target) * 10000) / 100 : null;

      let status: "HIJAU" | "KUNING" | "MERAH" | "BELUM" = "BELUM";
      if (!hasInput) {
        status = "BELUM";
        belum++;
      } else if (persen !== null) {
        if (persen >= 80) {
          status = "HIJAU";
          hijau++;
        } else if (persen >= 50) {
          status = "KUNING";
          kuning++;
        } else {
          status = "MERAH";
          merah++;
        }
        terinput++;
      } else {
        // Realisasi terisi tetapi target desa belum ditetapkan
        status = "HIJAU";
        hijau++;
        terinput++;
      }

      totalRealisasi += realisasi;
      totalTarget += target;

      return {
        desaId: d.id,
        kodeDesa: d.kodeDesa,
        namaDesa: d.namaDesa,
        isKelurahan: d.isKelurahan,
        kecamatanId: d.kecamatanId,
        namaKecamatan: d.kecamatan.namaKecamatan,
        faskesId: d.faskesId,
        namaFaskes: d.faskes?.namaFaskes ?? null,
        target,
        realisasi,
        persen,
        status,
        bulanan: a?.bulanan ?? new Array(12).fill(0),
      };
    });

    return {
      tahun,
      bulan,
      indikatorId: targetIndikatorId || null,
      availableIndikators,
      summary: {
        totalDesa: data.length,
        terinput,
        hijau,
        kuning,
        merah,
        belum,
        totalRealisasi,
        totalTarget,
      },
      data,
    };
  }
}
