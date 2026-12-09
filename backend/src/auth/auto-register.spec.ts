import {
  ensureKepalaBidangUsers,
  ensureKepalaSeksiUsers,
} from "./auto-register";

describe("ensureKepalaBidangUsers", () => {
  const simpegItems = [
    {
      jabatanId: "1",
      jabatanSimpeg: "KEPALA BIDANG KESEHATAN MASYARAKAT",
      kodeBidang: "KESMAS",
      namaBidang: "Bidang Kesehatan Masyarakat",
      kepalaBidang: "dr. Baru (NIP: 19800101)",
      pejabatNama: "dr. Baru",
      pejabatNip: "19800101",
    },
    {
      jabatanId: "2",
      jabatanSimpeg: "SEKRETARIS DINAS KESEHATAN",
      kodeBidang: "SEKR",
      namaBidang: "Sekretariat",
      kepalaBidang: "Sekretaris (NIP: 19790101)",
      pejabatNama: "Sekretaris",
      pejabatNip: "19790101",
    },
  ];

  function makeMocks(usersByNip: Record<string, any>, activeFormer: any[] = []) {
    const createdUsers: any[] = [];
    const updatedUsers: any[] = [];
    const deletedSessions: any[] = [];

    const db: any = {
      penanggungJawab: {
        findFirst: jest.fn().mockResolvedValue({ id: "bidang-kesmas" }),
        create: jest.fn(),
      },
      user: {
        findUnique: jest.fn(({ where }) =>
          Promise.resolve(usersByNip[where.nip] ?? null),
        ),
        create: jest.fn(({ data }) => {
          createdUsers.push(data);
          return Promise.resolve({ id: "new-id", ...data });
        }),
        update: jest.fn(({ where, data }) => {
          updatedUsers.push({ where, data });
          return Promise.resolve({ id: where.id, ...data });
        }),
        findMany: jest.fn().mockResolvedValue(activeFormer),
      },
      session: {
        deleteMany: jest.fn(({ where }) => {
          deletedSessions.push(where);
          return Promise.resolve({ count: 1 });
        }),
      },
    };
    const egov: any = {
      getBidangDanSekretariatDinkes: jest.fn().mockResolvedValue(simpegItems),
    };

    return { db, egov, createdUsers, updatedUsers, deletedSessions };
  }

  it("auto-registers Kepala Bidang and Sekretaris Dinas as AKUN_BIDANG", async () => {
    const { db, egov, createdUsers } = makeMocks({});
    const changed = await ensureKepalaBidangUsers(db, egov);

    expect(changed).toBe(2);
    expect(createdUsers).toEqual([
      expect.objectContaining({
        nip: "19800101",
        name: "dr. Baru",
        role: "AKUN_BIDANG",
        bidangId: "bidang-kesmas",
        isActive: true,
      }),
      expect.objectContaining({
        nip: "19790101",
        name: "Sekretaris",
        role: "AKUN_BIDANG",
        bidangId: "bidang-kesmas",
        isActive: true,
      }),
    ]);
  });

  it("reactivates and updates an existing non-admin user promoted to Kepala Bidang", async () => {
    const { db, egov, updatedUsers, deletedSessions } = makeMocks({
      "19800101": {
        id: "u-1",
        nip: "19800101",
        name: "dr. Baru",
        jabatan: "Staf",
        role: "AKUN_SEKSI",
        bidangId: "old-bidang",
        isActive: false,
      },
      "19790101": {
        id: "u-sekr",
        nip: "19790101",
        name: "Sekretaris",
        jabatan: "SEKRETARIS DINAS KESEHATAN",
        role: "AKUN_BIDANG",
        bidangId: "bidang-kesmas",
        isActive: true,
      },
    });

    const changed = await ensureKepalaBidangUsers(db, egov);
    expect(changed).toBe(1);
    expect(updatedUsers[0]).toEqual({
      where: { id: "u-1" },
      data: expect.objectContaining({
        role: "AKUN_BIDANG",
        bidangId: "bidang-kesmas",
        seksiId: null,
        faskesId: null,
        isActive: true,
      }),
    });
    expect(deletedSessions).toEqual([{ userId: "u-1" }]);
  });

  it("preserves ADMIN_DINKES even if they are also Kepala Bidang", async () => {
    const { db, egov, updatedUsers } = makeMocks({
      "19800101": {
        id: "u-admin",
        nip: "19800101",
        role: "ADMIN_DINKES",
        isActive: true,
      },
    });

    await ensureKepalaBidangUsers(db, egov);
    expect(updatedUsers).toHaveLength(0);
  });

  it("deactivates former Kepala Bidang rotated out of Dinkes and revokes sessions", async () => {
    const { db, egov, updatedUsers, deletedSessions } = makeMocks(
      {
        "19800101": {
          id: "u-new",
          nip: "19800101",
          name: "dr. Baru",
          jabatan: "KEPALA BIDANG KESEHATAN MASYARAKAT",
          role: "AKUN_BIDANG",
          bidangId: "bidang-kesmas",
          isActive: true,
        },
        "19790101": {
          id: "u-sekr",
          nip: "19790101",
          name: "Sekretaris",
          jabatan: "SEKRETARIS DINAS KESEHATAN",
          role: "AKUN_BIDANG",
          bidangId: "bidang-kesmas",
          isActive: true,
        },
      },
      [{ id: "u-old-kabid" }],
    );

    const changed = await ensureKepalaBidangUsers(db, egov);
    expect(changed).toBe(1);
    expect(updatedUsers).toEqual([
      { where: { id: "u-old-kabid" }, data: { isActive: false } },
    ]);
    expect(deletedSessions).toEqual([{ userId: "u-old-kabid" }]);
  });
});

describe("ensureKepalaSeksiUsers", () => {
  const simpegSeksiItems = [
    {
      jabatanId: "10",
      jabatanSimpeg: "KEPALA SEKSI KESEHATAN KELUARGA",
      kodeSeksi: "SEKSI-KESGA",
      namaSeksi: "Seksi Kesehatan Keluarga",
      kodeBidang: "KESMAS",
      kepalaSeksi: "Budi, SKM (NIP: 19850505)",
      pejabatNama: "Budi, SKM",
      pejabatNip: "19850505",
    },
    {
      jabatanId: "11",
      jabatanSimpeg: "STAF SEKSI KESEHATAN KELUARGA",
      kodeSeksi: "SEKSI-KESGA",
      namaSeksi: "Seksi Kesehatan Keluarga",
      kodeBidang: "KESMAS",
      kepalaSeksi: "Staf (NIP: 19900101)",
      pejabatNama: "Staf",
      pejabatNip: "19900101",
    },
  ];

  function makeSeksiMocks(usersByNip: Record<string, any>, activeFormer: any[] = []) {
    const createdUsers: any[] = [];
    const updatedUsers: any[] = [];
    const deletedSessions: any[] = [];

    const db: any = {
      penanggungJawab: {
        findFirst: jest.fn().mockResolvedValue({ id: "bidang-kesmas" }),
        create: jest.fn(),
      },
      seksi: {
        findFirst: jest.fn().mockResolvedValue({ id: "seksi-kesga" }),
        create: jest.fn(),
      },
      user: {
        findUnique: jest.fn(({ where }) =>
          Promise.resolve(usersByNip[where.nip] ?? null),
        ),
        create: jest.fn(({ data }) => {
          createdUsers.push(data);
          return Promise.resolve({ id: "new-seksi-id", ...data });
        }),
        update: jest.fn(({ where, data }) => {
          updatedUsers.push({ where, data });
          return Promise.resolve({ id: where.id, ...data });
        }),
        findMany: jest.fn().mockResolvedValue(activeFormer),
      },
      session: {
        deleteMany: jest.fn(({ where }) => {
          deletedSessions.push(where);
          return Promise.resolve({ count: 1 });
        }),
      },
    };
    const egov: any = {
      getSeksiDinkesFromSimpeg: jest.fn().mockResolvedValue(simpegSeksiItems),
    };

    return { db, egov, createdUsers, updatedUsers, deletedSessions };
  }

  it("auto-registers Kepala Seksi as AKUN_SEKSI and ignores regular staff", async () => {
    const { db, egov, createdUsers } = makeSeksiMocks({});
    const changed = await ensureKepalaSeksiUsers(db, egov);

    expect(changed).toBe(1);
    expect(createdUsers).toEqual([
      expect.objectContaining({
        nip: "19850505",
        name: "Budi, SKM",
        role: "AKUN_SEKSI",
        bidangId: "bidang-kesmas",
        seksiId: "seksi-kesga",
        isActive: true,
      }),
    ]);
  });

  it("deactivates former Kepala Seksi rotated out of Dinkes", async () => {
    const { db, egov, updatedUsers, deletedSessions } = makeSeksiMocks(
      {
        "19850505": {
          id: "u-seksi-new",
          nip: "19850505",
          name: "Budi, SKM",
          jabatan: "KEPALA SEKSI KESEHATAN KELUARGA",
          role: "AKUN_SEKSI",
          bidangId: "bidang-kesmas",
          seksiId: "seksi-kesga",
          isActive: true,
        },
      },
      [{ id: "u-old-kasi" }],
    );

    const changed = await ensureKepalaSeksiUsers(db, egov);
    expect(changed).toBe(1);
    expect(updatedUsers).toEqual([
      { where: { id: "u-old-kasi" }, data: { isActive: false } },
    ]);
    expect(deletedSessions).toEqual([{ userId: "u-old-kasi" }]);
  });
});
