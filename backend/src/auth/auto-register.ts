import { PrismaService } from "../prisma/prisma.service";
import { EgovService } from "./egov.service";

const isKepalaBidangJabatan = (jabatan: string) => {
  const upper = jabatan.toUpperCase();
  return upper.includes("KEPALA BIDANG") || upper.includes("SEKRETARIS DINAS");
};

const isKepalaSeksiJabatan = (jabatan: string) => {
  const upper = jabatan.toUpperCase();
  return upper.includes("KEPALA SEKSI") || upper.includes("KEPALA SUB BAGIAN");
};

const BIDANG_FALLBACK_NAMES: Record<string, string> = {
  SEKR: "Sekretariat",
  KESMAS: "Bidang Kesehatan Masyarakat",
  P2P: "Bidang Pencegahan dan Pengendalian Penyakit",
  YANKES: "Bidang Pelayanan Kesehatan",
  FARMALKES: "Bidang Farmasi dan Alat Kesehatan",
};

/**
 * Syncs Kepala Bidang users from SIMPEG:
 * - Creates or reactivates/updates active Kepala Bidang Dinkes as `AKUN_BIDANG`
 *   linked to their `PenanggungJawab` record (preserving `ADMIN_DINKES` / `KEPALA_DINAS`).
 * - Deactivates former Kepala Bidang accounts (whose `jabatan` is `KEPALA BIDANG`)
 *   that are no longer active Kepala Bidang in SIMPEG, and revokes their sessions.
 */
export async function ensureKepalaBidangUsers(
  db: PrismaService,
  egov: EgovService,
): Promise<number> {
  let simpegItems: Awaited<
    ReturnType<EgovService["getBidangDanSekretariatDinkes"]>
  >;
  try {
    simpegItems = await egov.getBidangDanSekretariatDinkes();
  } catch {
    return 0;
  }

  const kepalaBidangItems = simpegItems.filter(
    (item) => !!item.pejabatNip && isKepalaBidangJabatan(item.jabatanSimpeg),
  );

  let changed = 0;
  const activeNips = new Set<string>();

  for (const item of kepalaBidangItems) {
    activeNips.add(item.pejabatNip);

    let bidang = await db.penanggungJawab.findFirst({
      where: {
        OR: [
          { kodeBidang: item.kodeBidang },
          { namaBidang: { equals: item.namaBidang, mode: "insensitive" } },
        ],
      },
    });

    if (!bidang) {
      bidang = await db.penanggungJawab.create({
        data: {
          kodeBidang: item.kodeBidang,
          namaBidang: item.namaBidang,
          kepalaBidang: item.kepalaBidang,
        },
      });
    }

    const existing = await db.user.findUnique({
      where: { nip: item.pejabatNip },
    });

    if (!existing) {
      try {
        await db.user.create({
          data: {
            nip: item.pejabatNip,
            name: item.pejabatNama,
            jabatan: item.jabatanSimpeg,
            role: "AKUN_BIDANG",
            bidangId: bidang.id,
            isActive: true,
          },
        });
        changed++;
      } catch {
        // Ignore concurrent creation race (unique nip)
      }
      continue;
    }

    if (existing.role === "ADMIN_DINKES" || existing.role === "KEPALA_DINAS") {
      continue;
    }

    const needsRoleOrAccessUpdate =
      existing.role !== "AKUN_BIDANG" ||
      existing.bidangId !== bidang.id ||
      !existing.isActive;
    const needsProfileUpdate =
      existing.name !== item.pejabatNama ||
      existing.jabatan !== item.jabatanSimpeg;

    if (needsRoleOrAccessUpdate || needsProfileUpdate) {
      await db.user.update({
        where: { id: existing.id },
        data: {
          name: item.pejabatNama,
          jabatan: item.jabatanSimpeg,
          role: "AKUN_BIDANG",
          bidangId: bidang.id,
          seksiId: null,
          faskesId: null,
          isActive: true,
        },
      });
      if (needsRoleOrAccessUpdate) {
        await db.session.deleteMany({ where: { userId: existing.id } });
      }
      changed++;
    }
  }

  if (activeNips.size > 0) {
    const formerKepalaBidang = await db.user.findMany({
      where: {
        role: "AKUN_BIDANG",
        isActive: true,
        OR: [
          { jabatan: { contains: "KEPALA BIDANG", mode: "insensitive" } },
          { jabatan: { contains: "SEKRETARIS DINAS", mode: "insensitive" } },
        ],
        nip: { notIn: [...activeNips] },
      },
      select: { id: true },
    });

    for (const oldUser of formerKepalaBidang) {
      await db.user.update({
        where: { id: oldUser.id },
        data: { isActive: false },
      });
      await db.session.deleteMany({ where: { userId: oldUser.id } });
      changed++;
    }
  }

  return changed;
}

/**
 * Syncs Kepala Seksi / Kepala Sub Bagian users from SIMPEG:
 * - Creates or reactivates/updates active Kepala Seksi Dinkes as `AKUN_SEKSI`
 *   linked to their `PenanggungJawab` (bidang) and `Seksi` records
 *   (preserving `ADMIN_DINKES`, `KEPALA_DINAS`, and `AKUN_BIDANG`).
 * - Deactivates former Kepala Seksi accounts that are no longer active
 *   Kepala Seksi in SIMPEG, and revokes their sessions.
 */
export async function ensureKepalaSeksiUsers(
  db: PrismaService,
  egov: EgovService,
): Promise<number> {
  let simpegItems: Awaited<ReturnType<EgovService["getSeksiDinkesFromSimpeg"]>>;
  try {
    simpegItems = await egov.getSeksiDinkesFromSimpeg();
  } catch {
    return 0;
  }

  const kepalaSeksiItems = simpegItems.filter(
    (item) => !!item.pejabatNip && isKepalaSeksiJabatan(item.jabatanSimpeg),
  );

  let changed = 0;
  const activeNips = new Set<string>();

  for (const item of kepalaSeksiItems) {
    activeNips.add(item.pejabatNip);

    let bidang = await db.penanggungJawab.findFirst({
      where: { kodeBidang: item.kodeBidang },
    });
    if (!bidang) {
      bidang = await db.penanggungJawab.create({
        data: {
          kodeBidang: item.kodeBidang,
          namaBidang:
            BIDANG_FALLBACK_NAMES[item.kodeBidang] ?? `Bidang ${item.kodeBidang}`,
        },
      });
    }

    let seksi = await db.seksi.findFirst({
      where: {
        OR: [
          { kodeSeksi: item.kodeSeksi },
          { namaSeksi: { equals: item.namaSeksi, mode: "insensitive" } },
        ],
      },
    });
    if (!seksi) {
      seksi = await db.seksi.create({
        data: {
          kodeSeksi: item.kodeSeksi,
          namaSeksi: item.namaSeksi,
          kepalaSeksi: item.kepalaSeksi,
          bidangId: bidang.id,
        },
      });
    }

    const existing = await db.user.findUnique({
      where: { nip: item.pejabatNip },
    });

    if (!existing) {
      try {
        await db.user.create({
          data: {
            nip: item.pejabatNip,
            name: item.pejabatNama,
            jabatan: item.jabatanSimpeg,
            role: "AKUN_SEKSI",
            bidangId: bidang.id,
            seksiId: seksi.id,
            isActive: true,
          },
        });
        changed++;
      } catch {
        // Ignore concurrent creation race (unique nip)
      }
      continue;
    }

    if (
      existing.role === "ADMIN_DINKES" ||
      existing.role === "KEPALA_DINAS" ||
      existing.role === "AKUN_BIDANG"
    ) {
      continue;
    }

    const needsRoleOrAccessUpdate =
      existing.role !== "AKUN_SEKSI" ||
      existing.bidangId !== bidang.id ||
      existing.seksiId !== seksi.id ||
      !existing.isActive;
    const needsProfileUpdate =
      existing.name !== item.pejabatNama ||
      existing.jabatan !== item.jabatanSimpeg;

    if (needsRoleOrAccessUpdate || needsProfileUpdate) {
      await db.user.update({
        where: { id: existing.id },
        data: {
          name: item.pejabatNama,
          jabatan: item.jabatanSimpeg,
          role: "AKUN_SEKSI",
          bidangId: bidang.id,
          seksiId: seksi.id,
          faskesId: null,
          isActive: true,
        },
      });
      if (needsRoleOrAccessUpdate) {
        await db.session.deleteMany({ where: { userId: existing.id } });
      }
      changed++;
    }
  }

  if (activeNips.size > 0) {
    const formerKepalaSeksi = await db.user.findMany({
      where: {
        role: "AKUN_SEKSI",
        isActive: true,
        OR: [
          { jabatan: { contains: "KEPALA SEKSI", mode: "insensitive" } },
          { jabatan: { contains: "KEPALA SUB BAGIAN", mode: "insensitive" } },
        ],
        nip: { notIn: [...activeNips] },
      },
      select: { id: true },
    });

    for (const oldUser of formerKepalaSeksi) {
      await db.user.update({
        where: { id: oldUser.id },
        data: { isActive: false },
      });
      await db.session.deleteMany({ where: { userId: oldUser.id } });
      changed++;
    }
  }

  return changed;
}

export async function ensureSimpegPejabatUsers(
  db: PrismaService,
  egov: EgovService,
): Promise<number> {
  const bidangChanged = await ensureKepalaBidangUsers(db, egov);
  const seksiChanged = await ensureKepalaSeksiUsers(db, egov);
  return bidangChanged + seksiChanged;
}

const PEJABAT_SYNC_TTL_MS = 10 * 60 * 1000;
let lastPejabatSyncAt = 0;
let inFlightPejabatSync: Promise<number> | null = null;

/**
 * Throttled & single-flight wrapper for request handlers so listing/filtering
 * users never blocks on remote SIMPEG syncs on every request.
 */
export function ensureSimpegPejabatUsersCached(
  db: PrismaService,
  egov: EgovService,
  ttlMs = PEJABAT_SYNC_TTL_MS,
): Promise<number> {
  const now = Date.now();
  if (lastPejabatSyncAt > 0 && now - lastPejabatSyncAt < ttlMs) {
    return Promise.resolve(0);
  }
  if (inFlightPejabatSync) {
    return inFlightPejabatSync;
  }
  inFlightPejabatSync = ensureSimpegPejabatUsers(db, egov)
    .then((changed) => {
      lastPejabatSyncAt = Date.now();
      return changed;
    })
    .finally(() => {
      inFlightPejabatSync = null;
    });
  return inFlightPejabatSync;
}
