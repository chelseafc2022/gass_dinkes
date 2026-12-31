import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import {
  Actor,
  assertWriter,
  defaultPermission,
  hardPermission,
} from "../common/policy";
import { EgovService } from "../auth/egov.service";
import { ensureKepalaBidangUsers, ensureKepalaSeksiUsers } from "../auth/auto-register";
const text = z.string().trim().min(1).max(2000),
  opt = z.string().trim().max(2000).nullable().optional();
const config = {
  satuan: {
    model: "satuan",
    name: "namaSatuan",
    schema: z.object({ namaSatuan: text, simbol: opt, keterangan: opt }),
  },
  sumber_dana: {
    model: "sumberDana",
    name: "namaSumberDana",
    schema: z.object({
      kodeSumberDana: opt,
      namaSumberDana: text,
      keterangan: opt,
    }),
  },
  program: {
    model: "program",
    name: "namaProgram",
    schema: z.object({
      kodeProgram: text,
      namaProgram: text,
      tahun: z.number().int().min(2000).max(2100),
      isAksesFaskes: z.boolean().default(false),
      bidangId: opt,
    }),
  },
  kegiatan: {
    model: "kegiatan",
    name: "namaKegiatan",
    schema: z.object({
      programId: text,
      kodeKegiatan: text,
      namaKegiatan: text,
      bidangId: opt,
      bidangIds: z.array(text).optional(),
    }),
  },
  sub_kegiatan: {
    model: "subKegiatan",
    name: "namaSubKegiatan",
    schema: z.object({
      kegiatanId: text,
      kodeSubKegiatan: text,
      namaSubKegiatan: text,
      sumberDana: opt,
      seksiIds: z.array(text).optional(),
    }),
  },
  indikator: {
    model: "indikator",
    name: "namaIndikator",
    schema: z.object({
      subKegiatanId: text,
      namaIndikator: text,
      satuanId: text,
      kategoriIndikator: z.enum(["IKK", "IKU", "SPM", "INDIKATOR_PROGRAM"]),
      batasTanggalInput: z.number().int().min(1).max(28).nullable().optional(),
      seksiIds: z.array(text).min(1).optional(),
      bidangIds: z.array(text).optional(),
    }),
  },
  kecamatan: {
    model: "kecamatan",
    name: "namaKecamatan",
    schema: z.object({ kodeKecamatan: text, namaKecamatan: text }),
  },
  faskes: {
    model: "faskes",
    name: "namaFaskes",
    schema: z.object({
      namaFaskes: text,
      jenisFaskes: z.enum([
        "PUSKESMAS",
        "KLINIK",
        "RUMAH_SAKIT",
        "LABORATORIUM",
        "DINAS_KESEHATAN",
      ]),
      kecamatanId: text,
      alamat: opt,
    }),
  },
  bidang: {
    model: "penanggungJawab",
    name: "namaBidang",
    schema: z.object({ kodeBidang: opt, namaBidang: text, kepalaBidang: opt }),
  },
  seksi: {
    model: "seksi",
    name: "namaSeksi",
    schema: z.object({
      bidangId: text,
      kodeSeksi: opt,
      namaSeksi: text,
      kepalaSeksi: opt,
    }),
  },
};
export type MasterKind = keyof typeof config;
@Injectable()
export class MasterService {
  constructor(
    private db: PrismaService,
    private egov: EgovService,
  ) {}
  private programWhereForBidang(bidangId: string) {
    return {
      OR: [
        { bidangId },
        {
          kegiatan: {
            some: {
              OR: [{ bidangId }, { bidangs: { some: { bidangId } } }],
            },
          },
        },
      ],
    };
  }

  private async context(kind: string, u: Actor) {
    const c = config[kind as MasterKind];
    if (!c) throw new NotFoundException();
    const menu = `master_${kind}`;
    const p = await this.db.menuPermission.findUnique({
      where: { role_menuKey: { role: u.role, menuKey: menu } },
    });
    if (
      !hardPermission(u.role, menu) ||
      !(p?.canAccess ?? defaultPermission(u.role, menu))
    )
      throw new ForbiddenException("Akses data master tidak diizinkan.");
    let where: any = {};
    if (u.role === "AKUN_BIDANG") {
      if (!u.bidangId) throw new ForbiddenException("Bidang belum ditetapkan.");
      where =
        kind === "program"
          ? this.programWhereForBidang(u.bidangId)
          : kind === "kegiatan"
            ? {
                OR: [
                  { bidangId: u.bidangId },
                  { bidangs: { some: { bidangId: u.bidangId } } },
                  { program: { bidangId: u.bidangId } },
                ],
              }
            : kind === "sub_kegiatan"
              ? {
                  kegiatan: {
                    OR: [
                      { bidangId: u.bidangId },
                      { bidangs: { some: { bidangId: u.bidangId } } },
                      { program: { bidangId: u.bidangId } },
                    ],
                  },
                }
              : kind === "seksi"
                ? { bidangId: u.bidangId }
                : kind === "sumber_dana" || kind === "satuan"
                  ? {}
                  : {
                      subKegiatan: {
                        kegiatan: {
                          OR: [
                            { bidangId: u.bidangId },
                            { bidangs: { some: { bidangId: u.bidangId } } },
                            { program: { bidangId: u.bidangId } },
                          ],
                        },
                      },
                    };
    } else if (u.role === "AKUN_SEKSI") {
      if (!u.seksiId) throw new ForbiddenException("Seksi belum ditetapkan.");
      where =
        kind === "sub_kegiatan"
          ? { OR: [{ seksi: { some: { seksiId: u.seksiId } } }, { kegiatan: { bidangId: u.bidangId } }] }
          : kind === "seksi"
            ? { id: u.seksiId }
            : kind === "sumber_dana" || kind === "satuan"
              ? {}
              : { OR: [{ seksi: { some: { seksiId: u.seksiId } } }, { subKegiatan: { seksi: { some: { seksiId: u.seksiId } } } }] };
    }
    return { c, where, model: (this.db as any)[c.model] };
  }
  async list(
    kind: string,
    u: Actor,
    q: {
      search?: string;
      page?: string;
      limit?: string;
      programId?: string;
      bidangId?: string;
      tahun?: string;
      kegiatanId?: string;
      sumberDana?: string;
    },
  ) {
    const { c, where, model } = await this.context(kind, u);
    const page = Math.max(1, Number(q.page) || 1),
      limit = Math.min(100, Math.max(1, Number(q.limit) || 20));

    // Auto-sync bidang dari SIMPEG secara transparan agar selalu mengikuti pejabat terbaru
    if (kind === "bidang" && !q.search) {
      try {
        await this.syncSimpegBidang(u);
      } catch {
        // Fallback aman ke data lokal jika server SIMPEG sedang offline
      }
    }

    // Auto-sync seksi dari SIMPEG jika data seksi masih kosong
    if (kind === "seksi" && !q.search) {
      try {
        const count = await this.db.seksi.count();
        if (count === 0) {
          await this.syncSimpegSeksi(u);
        }
      } catch {
        // Fallback aman ke data lokal jika koneksi SIMPEG offline
      }
    }

    // Auto-sync kecamatan dari E-Gov jika data lokal masih kosong
    if (kind === "kecamatan") {
      try {
        const count = await this.db.kecamatan.count();
        if (count === 0) {
          await this.syncEgovKecamatan(u);
        }
      } catch {
        // Fallback aman ke data lokal jika koneksi E-Gov sedang offline
      }
    }

    // Auto-sync faskes dari SIMPEG jika data lokal masih kosong
    if (kind === "faskes") {
      try {
        const count = await this.db.faskes.count();
        if (count === 0) {
          await this.syncSimpegFaskes(u);
        }
      } catch {
        // Fallback aman ke data lokal jika server SIMPEG sedang offline
      }
    }

    if (q.search) where[c.name] = { contains: q.search, mode: "insensitive" };
    if (q.tahun && q.tahun !== "all") {
      const year = Number(q.tahun);
      if (!isNaN(year)) {
        if (kind === "program") where.tahun = year;
        else if (kind === "kegiatan") where.program = { ...where.program, tahun: year };
        else if (kind === "sub_kegiatan") where.kegiatan = { ...where.kegiatan, program: { ...where.kegiatan?.program, tahun: year } };
        else if (kind === "indikator") where.subKegiatan = { ...where.subKegiatan, kegiatan: { ...where.subKegiatan?.kegiatan, program: { ...where.subKegiatan?.kegiatan?.program, tahun: year } } };
      }
    }
    if (q.programId && q.programId !== "all") {
      if (kind === "kegiatan") where.programId = q.programId;
      else if (kind === "sub_kegiatan") where.kegiatan = { ...where.kegiatan, programId: q.programId };
      else if (kind === "indikator") where.subKegiatan = { ...where.subKegiatan, kegiatan: { ...where.subKegiatan?.kegiatan, programId: q.programId } };
    }
    if (q.kegiatanId && q.kegiatanId !== "all") {
      if (kind === "sub_kegiatan") where.kegiatanId = q.kegiatanId;
      else if (kind === "indikator") where.subKegiatan = { ...where.subKegiatan, kegiatanId: q.kegiatanId };
    }
    if (kind === "sub_kegiatan" && q.sumberDana && q.sumberDana !== "all") {
      const sd = q.sumberDana.trim();
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { sumberDana: sd },
            { sumberDana: { startsWith: `${sd}, ` } },
            { sumberDana: { endsWith: `, ${sd}` } },
            { sumberDana: { contains: `, ${sd}, ` } },
          ],
        },
      ];
    }
    if (q.bidangId && q.bidangId !== "all") {
      if (kind === "kegiatan") {
        const bidangFilter = {
          OR: [
            { bidangId: q.bidangId },
            { bidangs: { some: { bidangId: q.bidangId } } },
            { program: { bidangId: q.bidangId } },
          ],
        };
        where.AND = [...(where.AND || []), bidangFilter];
      } else if (kind === "sub_kegiatan") {
        where.kegiatan = {
          ...where.kegiatan,
          OR: [
            { bidangId: q.bidangId },
            { bidangs: { some: { bidangId: q.bidangId } } },
          ],
        };
      } else if (kind === "indikator") {
        where.OR = [
          { bidang: { some: { bidangId: q.bidangId } } },
          { subKegiatan: { kegiatan: { OR: [{ bidangId: q.bidangId }, { bidangs: { some: { bidangId: q.bidangId } } }] } } },
        ];
      } else if (kind === "seksi") where.bidangId = q.bidangId;
      else if (kind === "program") {
        where.AND = [...(where.AND || []), this.programWhereForBidang(q.bidangId)];
      }
    }
    const [data, total] = await Promise.all([
      model.findMany({
        where,
        orderBy: { [c.name]: "asc" },
        skip: (page - 1) * limit,
        take: limit,
        ...(kind === "kegiatan"
          ? {
              include: {
                bidang: true,
                bidangs: { include: { bidang: true } },
                program: true,
              },
            }
          : kind === "sub_kegiatan"
            ? {
                include: {
                  kegiatan: {
                    include: {
                      bidang: true,
                      bidangs: { include: { bidang: true } },
                      program: true,
                    },
                  },
                  seksi: { include: { seksi: true } },
                },
              }
            : kind === "indikator"
              ? {
                  include: {
                    bidang: true,
                    seksi: { include: { seksi: true } },
                    satuan: true,
                    subKegiatan: {
                      include: {
                        kegiatan: {
                          include: {
                            bidang: true,
                            bidangs: { include: { bidang: true } },
                            program: true,
                          },
                        },
                        seksi: { include: { seksi: true } },
                      },
                    },
                  },
                }
              : kind === "seksi"
                ? { include: { bidang: true } }
                : kind === "faskes"
                  ? { include: { kecamatan: true } }
                  : {}),
      }),
      model.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getEgovKecamatanList() {
    return this.egov.getKecamatanKonsel();
  }

  async syncEgovKecamatan(u: Actor) {
    assertWriter(u);
    const egovItems = await this.egov.getKecamatanKonsel();
    const results: any[] = [];
    let changedCount = 0;

    for (const item of egovItems) {
      const existing = await this.db.kecamatan.findFirst({
        where: {
          OR: [
            { kodeKecamatan: item.kodeKecamatan },
            { namaKecamatan: { equals: item.namaKecamatan, mode: "insensitive" } },
          ],
        },
      });

      if (existing) {
        if (
          existing.kodeKecamatan !== item.kodeKecamatan ||
          existing.namaKecamatan !== item.namaKecamatan
        ) {
          const updated = await this.db.kecamatan.update({
            where: { id: existing.id },
            data: {
              kodeKecamatan: item.kodeKecamatan,
              namaKecamatan: item.namaKecamatan,
            },
          });
          results.push(updated);
          changedCount++;
        } else {
          results.push(existing);
        }
      } else {
        const created = await this.db.kecamatan.create({
          data: {
            kodeKecamatan: item.kodeKecamatan,
            namaKecamatan: item.namaKecamatan,
          },
        });
        results.push(created);
        changedCount++;
      }
    }

    if (changedCount > 0) {
      await this.db.auditLog.create({
        data: {
          userId: u.id,
          action: "SYNC_EGOV",
          entity: "kecamatan",
          entityId: "sync_batch",
          details: JSON.stringify({ changedCount, total: results.length }),
        },
      });
    }

    await ensureKepalaBidangUsers(this.db, this.egov);

    return {
      message:
        changedCount > 0
          ? `Berhasil menyinkronkan ${changedCount} data kecamatan dari E-Gov.`
          : `Data kecamatan sudah mutakhir sesuai master E-Gov (${results.length} Kecamatan).`,
      data: results,
      changedCount,
      total: results.length,
    };
  }

  async getSimpegFaskesList() {
    return this.egov.getFaskesFromSimpeg();
  }

  async syncSimpegFaskes(u: Actor) {
    assertWriter(u);
    const simpegItems = await this.egov.getFaskesFromSimpeg();

    // Pastikan master kecamatan sudah ada, jika belum lakukan sinkronisasi kecamatan dahulu
    let kecamatans = await this.db.kecamatan.findMany();
    if (kecamatans.length === 0) {
      await this.syncEgovKecamatan(u);
      kecamatans = await this.db.kecamatan.findMany();
    }

    const kecMap = new Map<string, string>();
    for (const k of kecamatans) {
      kecMap.set(k.namaKecamatan.toUpperCase().trim(), k.id);
    }
    const defaultKecId = kecamatans[0]?.id;

    const results: any[] = [];
    let changedCount = 0;

    for (const item of simpegItems) {
      const targetKecUpper = item.targetKecamatanNama.toUpperCase().trim();
      const kecId = kecMap.get(targetKecUpper) || defaultKecId;
      if (!kecId) continue;

      const existing = await this.db.faskes.findFirst({
        where: {
          namaFaskes: { equals: item.namaFaskes, mode: "insensitive" },
        },
      });

      if (existing) {
        if (
          existing.namaFaskes !== item.namaFaskes ||
          existing.jenisFaskes !== item.jenisFaskes ||
          existing.kecamatanId !== kecId ||
          (item.alamat && existing.alamat !== item.alamat)
        ) {
          const updated = await this.db.faskes.update({
            where: { id: existing.id },
            data: {
              namaFaskes: item.namaFaskes,
              jenisFaskes: item.jenisFaskes,
              kecamatanId: kecId,
              ...(item.alamat ? { alamat: item.alamat } : {}),
            },
            include: { kecamatan: true },
          });
          results.push(updated);
          changedCount++;
        } else {
          results.push(existing);
        }
      } else {
        const created = await this.db.faskes.create({
          data: {
            namaFaskes: item.namaFaskes,
            jenisFaskes: item.jenisFaskes,
            kecamatanId: kecId,
            alamat: item.alamat,
          },
          include: { kecamatan: true },
        });
        results.push(created);
        changedCount++;
      }
    }

    if (changedCount > 0) {
      await this.db.auditLog.create({
        data: {
          userId: u.id,
          action: "SYNC_SIMPEG",
          entity: "faskes",
          entityId: "sync_batch",
          details: JSON.stringify({ changedCount, total: results.length }),
        },
      });
    }

    await ensureKepalaBidangUsers(this.db, this.egov);

    return {
      message:
        changedCount > 0
          ? `Berhasil menyinkronkan ${changedCount} fasilitas kesehatan dari SIMPEG.`
          : `Data fasilitas kesehatan sudah mutakhir sesuai SIMPEG (${results.length} Faskes).`,
      data: results,
      changedCount,
      total: results.length,
    };
  }

  async getSimpegBidangList() {
    return this.egov.getBidangDanSekretariatDinkes();
  }

  async syncSimpegBidang(u: Actor) {
    assertWriter(u);
    const simpegItems = await this.egov.getBidangDanSekretariatDinkes();
    const results: any[] = [];
    let changedCount = 0;

    for (const item of simpegItems) {
      const existing = await this.db.penanggungJawab.findFirst({
        where: {
          OR: [
            { kodeBidang: item.kodeBidang },
            { namaBidang: { equals: item.namaBidang, mode: "insensitive" } },
          ],
        },
      });

      if (existing) {
        if (
          existing.kepalaBidang !== item.kepalaBidang ||
          existing.kodeBidang !== item.kodeBidang
        ) {
          const updated = await this.db.penanggungJawab.update({
            where: { id: existing.id },
            data: {
              kodeBidang: item.kodeBidang,
              namaBidang: item.namaBidang,
              kepalaBidang: item.kepalaBidang,
            },
          });
          results.push(updated);
          changedCount++;
        } else {
          results.push(existing);
        }
      } else {
        const created = await this.db.penanggungJawab.create({
          data: {
            kodeBidang: item.kodeBidang,
            namaBidang: item.namaBidang,
            kepalaBidang: item.kepalaBidang,
          },
        });
        results.push(created);
        changedCount++;
      }
    }

    if (changedCount > 0) {
      await this.db.auditLog.create({
        data: {
          userId: u.id,
          action: "SYNC_SIMPEG",
          entity: "bidang",
          entityId: "sync_batch",
          details: JSON.stringify({ changedCount, total: results.length }),
        },
      });
    }

    await ensureKepalaBidangUsers(this.db, this.egov);

    return {
      message:
        changedCount > 0
          ? `Berhasil memperbarui ${changedCount} data pejabat bidang dari SIMPEG.`
          : "Data bidang & sekretariat sudah mutakhir sesuai SIMPEG.",
      data: results,
      changedCount,
    };
  }
  async getSimpegSeksiList() {
    return this.egov.getSeksiDinkesFromSimpeg();
  }

  async syncSimpegSeksi(u: Actor) {
    assertWriter(u);
    let bidangs = await this.db.penanggungJawab.findMany();
    if (bidangs.length === 0) {
      await this.syncSimpegBidang(u);
      bidangs = await this.db.penanggungJawab.findMany();
    }
    const bMap = new Map<string, string>();
    for (const b of bidangs) {
      if (b.kodeBidang) bMap.set(b.kodeBidang.toUpperCase(), b.id);
      bMap.set(b.namaBidang.toUpperCase(), b.id);
    }
    const defaultBidangId = bMap.get("KESMAS") || bidangs[0]?.id;

    const simpegItems = await this.egov.getSeksiDinkesFromSimpeg();
    const results: any[] = [];
    let changedCount = 0;

    for (const item of simpegItems) {
      const targetBidangId = bMap.get(item.kodeBidang) || defaultBidangId;
      if (!targetBidangId) continue;

      const existing = await this.db.seksi.findFirst({
        where: {
          OR: [
            { kodeSeksi: item.kodeSeksi },
            { namaSeksi: { equals: item.namaSeksi, mode: "insensitive" } },
          ],
        },
      });

      if (existing) {
        if (
          existing.kepalaSeksi !== item.kepalaSeksi ||
          existing.kodeSeksi !== item.kodeSeksi ||
          existing.bidangId !== targetBidangId
        ) {
          const updated = await this.db.seksi.update({
            where: { id: existing.id },
            data: {
              kodeSeksi: item.kodeSeksi,
              namaSeksi: item.namaSeksi,
              kepalaSeksi: item.kepalaSeksi,
              bidangId: targetBidangId,
            },
          });
          results.push(updated);
          changedCount++;
        } else {
          results.push(existing);
        }
      } else {
        const created = await this.db.seksi.create({
          data: {
            kodeSeksi: item.kodeSeksi,
            namaSeksi: item.namaSeksi,
            kepalaSeksi: item.kepalaSeksi,
            bidangId: targetBidangId,
          },
        });
        results.push(created);
        changedCount++;
      }
    }

    if (changedCount > 0) {
      await this.db.auditLog.create({
        data: {
          userId: u.id,
          action: "SYNC_SIMPEG",
          entity: "seksi",
          entityId: "sync_batch",
          details: JSON.stringify({ changedCount, total: results.length }),
        },
      });
    }

    await ensureKepalaSeksiUsers(this.db, this.egov);

    return {
      message:
        changedCount > 0
          ? `Berhasil memperbarui ${changedCount} data seksi teknis dari SIMPEG.`
          : `Data seksi teknis sudah mutakhir sesuai SIMPEG (${results.length} Seksi).`,
      data: results,
      changedCount,
    };
  }

  async save(kind: string, u: Actor, body: unknown, id?: string) {
    assertWriter(u);
    const { c, where, model } = await this.context(kind, u);
    if (id && !(await model.findFirst({ where: { ...where, id } })))
      throw new NotFoundException();
    const parsed: any = c.schema.strict().parse(body);
    if (u.role === "AKUN_BIDANG") {
      if (!u.bidangId) throw new ForbiddenException("Bidang belum ditetapkan.");
      if (kind === "program") {
        delete parsed.bidangId;
      } else if (kind === "kegiatan") {
        if (!parsed.bidangIds) parsed.bidangIds = [];
        if (!parsed.bidangIds.includes(u.bidangId)) parsed.bidangIds.push(u.bidangId);
        parsed.bidangId = u.bidangId;
      } else if (
        kind === "sub_kegiatan" &&
        !(await this.db.kegiatan.findFirst({
          where: {
            id: parsed.kegiatanId,
            OR: [
              { bidangId: u.bidangId },
              { bidangs: { some: { bidangId: u.bidangId } } },
              { program: { bidangId: u.bidangId } },
            ],
          },
        }))
      )
        throw new ForbiddenException("Kegiatan bukan kewenangan bidang Anda.");
    }
    if (kind === "program") {
      delete parsed.bidangId;
    }
    if (kind === "kegiatan") {
      const bIds: string[] = parsed.bidangIds
        ? [...new Set(parsed.bidangIds as string[])]
        : parsed.bidangId
          ? [parsed.bidangId]
          : [];
      delete parsed.bidangIds;
      parsed.bidangId = bIds[0] ?? null;
      parsed.bidangs = {
        ...(id ? { deleteMany: {} } : {}),
        create: bIds.map((bidangId) => ({ bidangId })),
      };
    }
    if (kind === "sub_kegiatan") {
      const seksiIds = parsed.seksiIds ? [...new Set(parsed.seksiIds)] : [];
      delete parsed.seksiIds;
      parsed.seksi = {
        ...(id ? { deleteMany: {} } : {}),
        create: (seksiIds as string[]).map((seksiId) => ({ seksiId })),
      };
    }
    if (kind === "indikator") {
      const seksiIds = parsed.seksiIds ? [...new Set(parsed.seksiIds)] : [];
      delete parsed.seksiIds;
      if (seksiIds.length > 0) {
        parsed.seksi = {
          ...(id ? { deleteMany: {} } : {}),
          create: (seksiIds as string[]).map((seksiId) => ({ seksiId })),
        };
        const sList = await this.db.seksi.findMany({
          where: { id: { in: seksiIds as string[] } },
          select: { bidangId: true },
        });
        const bList = [...new Set(sList.map((s) => s.bidangId))];
        parsed.bidang = {
          ...(id ? { deleteMany: {} } : {}),
          create: bList.map((bidangId) => ({ bidangId })),
        };
      } else if (parsed.bidangIds) {
        const ids = [...new Set(parsed.bidangIds)];
        parsed.bidang = {
          ...(id ? { deleteMany: {} } : {}),
          create: (ids as string[]).map((bidangId) => ({ bidangId })),
        };
      }
      delete parsed.bidangIds;
    }
    return this.db.$transaction(async (tx) => {
      const item = await (tx as any)[c.model][id ? "update" : "create"]({
        ...(id ? { where: { id } } : {}),
        data: parsed,
      });
      await tx.auditLog.create({
        data: {
          userId: u.id,
          action: id ? "UPDATE" : "CREATE",
          entity: kind,
          entityId: item.id,
          details: JSON.stringify(body),
        },
      });
      return item;
    });
  }
  private async collectCascadeIds(tx: any, kind: string, id: string) {
    let kegiatanIds: string[] = [];
    let subKegiatanIds: string[] = [];
    let indikatorIds: string[] = [];

    if (kind === "program") {
      const kegs = await tx.kegiatan.findMany({
        where: { programId: id },
        select: { id: true, kodeKegiatan: true, namaKegiatan: true },
      });
      kegiatanIds = kegs.map((k: any) => k.id);
      if (kegiatanIds.length) {
        const subs = await tx.subKegiatan.findMany({
          where: { kegiatanId: { in: kegiatanIds } },
          select: { id: true, kodeSubKegiatan: true, namaSubKegiatan: true },
        });
        subKegiatanIds = subs.map((s: any) => s.id);
        if (subKegiatanIds.length) {
          const inds = await tx.indikator.findMany({
            where: { subKegiatanId: { in: subKegiatanIds } },
            select: { id: true, namaIndikator: true },
          });
          indikatorIds = inds.map((i: any) => i.id);
          return { kegiatanIds, subKegiatanIds, indikatorIds, kegs, subs, inds };
        }
        return { kegiatanIds, subKegiatanIds, indikatorIds, kegs, subs, inds: [] };
      }
      return { kegiatanIds, subKegiatanIds, indikatorIds, kegs, subs: [], inds: [] };
    }

    if (kind === "kegiatan") {
      const subs = await tx.subKegiatan.findMany({
        where: { kegiatanId: id },
        select: { id: true, kodeSubKegiatan: true, namaSubKegiatan: true },
      });
      subKegiatanIds = subs.map((s: any) => s.id);
      if (subKegiatanIds.length) {
        const inds = await tx.indikator.findMany({
          where: { subKegiatanId: { in: subKegiatanIds } },
          select: { id: true, namaIndikator: true },
        });
        indikatorIds = inds.map((i: any) => i.id);
        return { kegiatanIds: [id], subKegiatanIds, indikatorIds, kegs: [], subs, inds };
      }
      return { kegiatanIds: [id], subKegiatanIds, indikatorIds, kegs: [], subs, inds: [] };
    }

    if (kind === "sub_kegiatan") {
      const inds = await tx.indikator.findMany({
        where: { subKegiatanId: id },
        select: { id: true, namaIndikator: true },
      });
      indikatorIds = inds.map((i: any) => i.id);
      return { kegiatanIds: [], subKegiatanIds: [id], indikatorIds, kegs: [], subs: [], inds };
    }

    if (kind === "indikator") {
      return { kegiatanIds: [], subKegiatanIds: [], indikatorIds: [id], kegs: [], subs: [], inds: [] };
    }

    return null;
  }

  async deleteImpact(kind: string, u: Actor, id: string) {
    if (u.role !== "ADMIN_DINKES")
      throw new ForbiddenException("Penghapusan hanya oleh Admin Dinkes.");
    const { where, model } = await this.context(kind, u);
    if (!(await model.findFirst({ where: { ...where, id } })))
      throw new NotFoundException();

    const tree = await this.collectCascadeIds(this.db, kind, id);
    if (!tree) {
      return { cascade: false, counts: {}, samples: {} };
    }

    const [capaianKinerjaCount, capaianKeuanganCount] = await Promise.all([
      tree.indikatorIds.length
        ? this.db.capaianKinerja.count({
            where: { indikatorId: { in: tree.indikatorIds } },
          })
        : 0,
      tree.subKegiatanIds.length
        ? this.db.capaianKeuangan.count({
            where: { subKegiatanId: { in: tree.subKegiatanIds } },
          })
        : 0,
    ]);

    return {
      cascade: true,
      counts: {
        kegiatan: kind === "program" ? tree.kegs.length : 0,
        subKegiatan:
          kind === "program" || kind === "kegiatan" ? tree.subs.length : 0,
        indikator:
          kind === "program" || kind === "kegiatan" || kind === "sub_kegiatan"
            ? tree.inds.length
            : 0,
        capaianKinerja: capaianKinerjaCount,
        capaianKeuangan: capaianKeuanganCount,
      },
      samples: {
        kegiatan: tree.kegs.slice(0, 5).map((k: any) => `${k.kodeKegiatan} — ${k.namaKegiatan}`),
        subKegiatan: tree.subs.slice(0, 5).map((s: any) => `${s.kodeSubKegiatan} — ${s.namaSubKegiatan}`),
        indikator: tree.inds.slice(0, 5).map((i: any) => i.namaIndikator),
      },
    };
  }

  async remove(kind: string, u: Actor, id: string) {
    if (u.role !== "ADMIN_DINKES")
      throw new ForbiddenException("Penghapusan hanya oleh Admin Dinkes.");
    const { c, where, model } = await this.context(kind, u);
    if (!(await model.findFirst({ where: { ...where, id } })))
      throw new NotFoundException();
    return this.db.$transaction(async (tx) => {
      const tree = await this.collectCascadeIds(tx, kind, id);
      if (tree) {
        if (tree.indikatorIds.length) {
          await tx.capaianKinerja.deleteMany({
            where: { indikatorId: { in: tree.indikatorIds } },
          });
          await tx.indikatorBidang.deleteMany({
            where: { indikatorId: { in: tree.indikatorIds } },
          });
          await tx.indikator.deleteMany({
            where: { id: { in: tree.indikatorIds } },
          });
        }
        if (tree.subKegiatanIds.length) {
          await tx.capaianKeuangan.deleteMany({
            where: { subKegiatanId: { in: tree.subKegiatanIds } },
          });
          await tx.subKegiatan.deleteMany({
            where: { id: { in: tree.subKegiatanIds } },
          });
        }
        if (tree.kegiatanIds.length) {
          await tx.kegiatan.deleteMany({
            where: { id: { in: tree.kegiatanIds } },
          });
        }
        if (kind === "program") {
          await tx.program.delete({ where: { id } });
        }
      } else {
        await (tx as any)[c.model].delete({ where: { id } });
      }
      await tx.auditLog.create({
        data: {
          userId: u.id,
          action: "DELETE",
          entity: kind,
          entityId: id,
          details: tree
            ? JSON.stringify({
                cascade: true,
                kegiatan: tree.kegiatanIds.length,
                subKegiatan: tree.subKegiatanIds.length,
                indikator: tree.indikatorIds.length,
              })
            : undefined,
        },
      });
      return { ok: true };
    });
  }
  // Restricted relation choices for permitted forms. Does not expose master-list endpoints to operators.
  async options(u: Actor) {
    const bidang = u.role === "AKUN_BIDANG" ? u.bidangId : undefined;
    const seksiFilter =
      u.role === "AKUN_BIDANG" && u.bidangId
        ? { bidangId: u.bidangId }
        : u.role === "AKUN_SEKSI" && u.seksiId
          ? { id: u.seksiId }
          : {};

    const [
      faskes,
      bidangs,
      seksis,
      satuan,
      sumber_dana,
      kecamatan,
      program,
      kegiatan,
      sub_kegiatan,
    ] = await Promise.all([
      this.db.faskes.findMany({
        where:
          u.role === "OPERATOR_PUSKESMAS"
            ? { id: u.faskesId || "__none__" }
            : {},
        select: { id: true, namaFaskes: true, jenisFaskes: true },
      }),
      this.db.penanggungJawab.findMany({
        where: bidang ? { id: bidang } : {},
        select: { id: true, namaBidang: true, kodeBidang: true },
      }),
      this.db.seksi.findMany({
        where: seksiFilter,
        select: { id: true, namaSeksi: true, kodeSeksi: true, bidangId: true, kepalaSeksi: true },
        orderBy: { namaSeksi: "asc" },
      }),
      ["ADMIN_DINKES", "AKUN_BIDANG", "AKUN_SEKSI"].includes(u.role)
        ? this.db.satuan.findMany()
        : [],
      ["ADMIN_DINKES", "AKUN_BIDANG", "AKUN_SEKSI"].includes(u.role)
        ? this.db.sumberDana.findMany({ orderBy: { namaSumberDana: "asc" } })
        : [],
      ["ADMIN_DINKES", "AKUN_BIDANG", "AKUN_SEKSI"].includes(u.role)
        ? this.db.kecamatan.findMany()
        : [],
      ["ADMIN_DINKES", "AKUN_BIDANG", "AKUN_SEKSI"].includes(u.role)
        ? this.db.program.findMany({
            where: bidang
              ? this.programWhereForBidang(bidang)
              : u.role === "AKUN_SEKSI" && u.seksiId
                ? {
                    kegiatan: {
                      some: {
                        OR: [
                          { subKegiatan: { some: { seksi: { some: { seksiId: u.seksiId } } } } },
                          ...(u.bidangId ? [{ bidangId: u.bidangId }, { bidangs: { some: { bidangId: u.bidangId } } }] : []),
                        ],
                      },
                    },
                  }
                : {},
          })
        : [],
      ["ADMIN_DINKES", "AKUN_BIDANG", "AKUN_SEKSI"].includes(u.role)
        ? this.db.kegiatan.findMany({
            where: bidang
              ? {
                  OR: [
                    { bidangId: bidang },
                    { bidangs: { some: { bidangId: bidang } } },
                    { program: { bidangId: bidang } },
                  ],
                }
              : {},
            include: {
              bidang: { select: { id: true, namaBidang: true, kodeBidang: true } },
              bidangs: { include: { bidang: { select: { id: true, namaBidang: true, kodeBidang: true } } } },
            },
          })
        : [],
      ["ADMIN_DINKES", "AKUN_BIDANG", "AKUN_SEKSI"].includes(u.role)
        ? this.db.subKegiatan.findMany({
            where: bidang
              ? {
                  kegiatan: {
                    OR: [
                      { bidangId: bidang },
                      { bidangs: { some: { bidangId: bidang } } },
                      { program: { bidangId: bidang } },
                    ],
                  },
                }
              : {},
            include: {
              kegiatan: {
                select: {
                  id: true,
                  kodeKegiatan: true,
                  namaKegiatan: true,
                  bidangId: true,
                  bidangs: { include: { bidang: { select: { id: true, namaBidang: true, kodeBidang: true } } } },
                },
              },
              seksi: { include: { seksi: { select: { id: true, namaSeksi: true, kodeSeksi: true, bidangId: true } } } },
            },
          })
        : [],
    ]);
    return {
      faskes,
      bidang: bidangs,
      seksi: seksis,
      satuan,
      sumber_dana,
      kecamatan,
      program,
      kegiatan,
      sub_kegiatan,
    };
  }
}
