import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Put,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import { CurrentUser, Menu } from "../auth/security";
import type { Actor } from "../common/policy";

const MONTH_FIELDS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "mei",
  "jun",
  "jul",
  "ags",
  "sep",
  "okt",
  "nov",
  "des",
] as const;

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Ags",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const moneySchema = z.number().finite().min(0).max(1e15);

const upsertBludSchema = z
  .object({
    faskesId: z.string().min(1),
    tahun: z.number().int().min(2000).max(2100),
    jenis: z.enum(["PENDAPATAN", "BELANJA"]),
    target: moneySchema.optional(),
    jan: moneySchema.optional(),
    feb: moneySchema.optional(),
    mar: moneySchema.optional(),
    apr: moneySchema.optional(),
    mei: moneySchema.optional(),
    jun: moneySchema.optional(),
    jul: moneySchema.optional(),
    ags: moneySchema.optional(),
    sep: moneySchema.optional(),
    okt: moneySchema.optional(),
    nov: moneySchema.optional(),
    des: moneySchema.optional(),
    catatan: z.string().max(1000).nullable().optional(),
  })
  .strict();

function emptyRow(jenis: "PENDAPATAN" | "BELANJA") {
  return {
    jenis,
    target: 0,
    jan: 0,
    feb: 0,
    mar: 0,
    apr: 0,
    mei: 0,
    jun: 0,
    jul: 0,
    ags: 0,
    sep: 0,
    okt: 0,
    nov: 0,
    des: 0,
    total: 0,
    persen: 0,
    catatan: null as string | null,
    updatedAt: null as string | null,
  };
}

function serializeRow(row: any, jenis: "PENDAPATAN" | "BELANJA") {
  if (!row) return emptyRow(jenis);
  const target = Number(row.target || 0);
  const values = MONTH_FIELDS.map((k) => Number(row[k] || 0));
  const total = values.reduce((a, b) => a + b, 0);
  const persen = target > 0 ? Math.round((total / target) * 10000) / 100 : 0;
  return {
    jenis,
    target,
    jan: values[0],
    feb: values[1],
    mar: values[2],
    apr: values[3],
    mei: values[4],
    jun: values[5],
    jul: values[6],
    ags: values[7],
    sep: values[8],
    okt: values[9],
    nov: values[10],
    des: values[11],
    total,
    persen,
    catatan: row.catatan ?? null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

@Controller("blud")
export class BludController {
  constructor(private readonly db: PrismaService) {}

  @Menu("capaian_keuangan")
  @Get()
  async list(
    @CurrentUser() user: Actor,
    @Query("tahun") tahunRaw?: string,
    @Query("faskesId") faskesIdRaw?: string,
    @Query("jenisFaskes") jenisFaskesRaw?: string,
  ) {
    const tahun = Number(tahunRaw) || new Date().getFullYear();
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) {
      throw new BadRequestException("Tahun tidak valid.");
    }

    const isOperator = user.role === "OPERATOR_PUSKESMAS";
    if (isOperator && !user.faskesId) {
      throw new ForbiddenException("Faskes operator belum ditetapkan.");
    }

    const scopedFaskesId = isOperator ? user.faskesId! : faskesIdRaw || undefined;
    const jenisFilter =
      jenisFaskesRaw && ["PUSKESMAS", "RUMAH_SAKIT"].includes(jenisFaskesRaw)
        ? [jenisFaskesRaw]
        : ["PUSKESMAS", "RUMAH_SAKIT"];

    const faskesList = await this.db.faskes.findMany({
      where: {
        jenisFaskes: { in: jenisFilter },
        ...(scopedFaskesId ? { id: scopedFaskesId } : {}),
      },
      include: { kecamatan: { select: { namaKecamatan: true } } },
      orderBy: [{ jenisFaskes: "desc" }, { namaFaskes: "asc" }],
    });

    const faskesIds = faskesList.map((f) => f.id);
    const records = faskesIds.length
      ? await this.db.capaianBlud.findMany({
          where: { tahun, faskesId: { in: faskesIds } },
        })
      : [];

    const byKey = new Map<string, any>();
    for (const r of records) {
      byKey.set(`${r.faskesId}:${r.jenis}`, r);
    }

    const monthlyPendapatan = new Array(12).fill(0);
    const monthlyBelanja = new Array(12).fill(0);
    let totalTargetPendapatan = 0;
    let totalPendapatan = 0;
    let totalTargetBelanja = 0;
    let totalBelanja = 0;
    let faskesSudahInput = 0;

    const data = faskesList.map((f) => {
      const pendapatan = serializeRow(
        byKey.get(`${f.id}:PENDAPATAN`),
        "PENDAPATAN",
      );
      const belanja = serializeRow(byKey.get(`${f.id}:BELANJA`), "BELANJA");
      const sisaSaldo = pendapatan.total - belanja.total;
      const rasioBelanja =
        pendapatan.total > 0
          ? Math.round((belanja.total / pendapatan.total) * 10000) / 100
          : 0;

      totalTargetPendapatan += pendapatan.target;
      totalPendapatan += pendapatan.total;
      totalTargetBelanja += belanja.target;
      totalBelanja += belanja.total;
      if (pendapatan.total > 0 || belanja.total > 0 || pendapatan.target > 0 || belanja.target > 0) {
        faskesSudahInput++;
      }

      MONTH_FIELDS.forEach((k, idx) => {
        monthlyPendapatan[idx] += pendapatan[k];
        monthlyBelanja[idx] += belanja[k];
      });

      return {
        faskesId: f.id,
        namaFaskes: f.namaFaskes,
        jenisFaskes: f.jenisFaskes,
        namaKecamatan: f.kecamatan?.namaKecamatan ?? "",
        pendapatan,
        belanja,
        sisaSaldo,
        rasioBelanja,
      };
    });

    const sisaSaldo = totalPendapatan - totalBelanja;
    const rasioBelanja =
      totalPendapatan > 0
        ? Math.round((totalBelanja / totalPendapatan) * 10000) / 100
        : 0;

    return {
      tahun,
      summary: {
        totalFaskes: faskesList.length,
        faskesSudahInput,
        totalTargetPendapatan,
        totalPendapatan,
        persenPendapatan:
          totalTargetPendapatan > 0
            ? Math.round((totalPendapatan / totalTargetPendapatan) * 10000) / 100
            : 0,
        totalTargetBelanja,
        totalBelanja,
        persenBelanja:
          totalTargetBelanja > 0
            ? Math.round((totalBelanja / totalTargetBelanja) * 10000) / 100
            : 0,
        rasioBelanja,
        sisaSaldo,
      },
      monthly: MONTH_LABELS.map((label, idx) => ({
        bulan: idx + 1,
        label,
        pendapatan: monthlyPendapatan[idx],
        belanja: monthlyBelanja[idx],
      })),
      data,
    };
  }

  @Menu("capaian_keuangan")
  @Put()
  async upsert(@CurrentUser() user: Actor, @Body() body: unknown) {
    if (
      !["ADMIN_DINKES", "OPERATOR_PUSKESMAS", "AKUN_BIDANG", "AKUN_SEKSI"].includes(
        user.role,
      )
    ) {
      throw new ForbiddenException(
        "Anda tidak memiliki kewenangan mengubah data Realisasi BLUD.",
      );
    }

    const parsed = upsertBludSchema.parse(body);

    if (user.role === "OPERATOR_PUSKESMAS") {
      if (!user.faskesId || user.faskesId !== parsed.faskesId) {
        throw new ForbiddenException(
          "Operator Puskesmas hanya dapat mengisi data BLUD fasilitasnya sendiri.",
        );
      }
    }

    const faskes = await this.db.faskes.findFirst({
      where: {
        id: parsed.faskesId,
        jenisFaskes: { in: ["PUSKESMAS", "RUMAH_SAKIT"] },
      },
      select: { id: true, namaFaskes: true },
    });
    if (!faskes) {
      throw new BadRequestException("Fasilitas kesehatan BLUD tidak ditemukan.");
    }

    const updateData: Record<string, any> = {
      updatedById: user.id,
    };
    if (parsed.target !== undefined) updateData.target = parsed.target;
    if (parsed.catatan !== undefined) updateData.catatan = parsed.catatan;
    for (const k of MONTH_FIELDS) {
      if (parsed[k] !== undefined) updateData[k] = parsed[k];
    }

    const saved = await this.db.capaianBlud.upsert({
      where: {
        faskesId_tahun_jenis: {
          faskesId: parsed.faskesId,
          tahun: parsed.tahun,
          jenis: parsed.jenis,
        },
      },
      create: {
        faskesId: parsed.faskesId,
        tahun: parsed.tahun,
        jenis: parsed.jenis,
        target: parsed.target ?? 0,
        jan: parsed.jan ?? 0,
        feb: parsed.feb ?? 0,
        mar: parsed.mar ?? 0,
        apr: parsed.apr ?? 0,
        mei: parsed.mei ?? 0,
        jun: parsed.jun ?? 0,
        jul: parsed.jul ?? 0,
        ags: parsed.ags ?? 0,
        sep: parsed.sep ?? 0,
        okt: parsed.okt ?? 0,
        nov: parsed.nov ?? 0,
        des: parsed.des ?? 0,
        catatan: parsed.catatan ?? null,
        updatedById: user.id,
      },
      update: updateData,
    });

    return serializeRow(saved, parsed.jenis);
  }
}
