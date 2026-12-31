"use client";
import { use, useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ColumnDef } from "@tanstack/react-table";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Database,
  Filter,
  FilterX,
  Layers3,
  Building2,
  Calendar,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { masterConfig, optionLabel } from "@/components/gass/master-config";
import { DataTable } from "@/components/gass/data-table";
import { SearchableCombobox } from "@/components/gass/users/searchable-combobox";
import { ErrorState, Loading } from "@/components/gass/shared";
import { useAuth } from "@/components/gass/providers";
import { useDebounced } from "@/hooks/use-debounced";
import { api, queryString, write } from "@/lib/api";
export default function Master({
  params,
}: {
  params: Promise<{ kind: string }>;
}) {
  const { kind } = use(params);
  const c = masterConfig[kind];
  const client = useQueryClient(),
    { user } = useAuth();

  const currentYear = new Date().getFullYear();
  const isYearFilteredKind = [
    "program",
    "kegiatan",
    "sub_kegiatan",
    "indikator",
  ].includes(kind);

  const [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [filterTahun, setFilterTahun] = useState(
      isYearFilteredKind ? String(currentYear) : "all",
    ),
    [filterProgramId, setFilterProgramId] = useState("all"),
    [filterBidangId, setFilterBidangId] = useState("all"),
    [filterKegiatanId, setFilterKegiatanId] = useState("all"),
    [filterSumberDana, setFilterSumberDana] = useState("all"),
    [editing, setEditing] = useState<any>(null),
    [form, setForm] = useState<any>({}),
    [modalProgramYear, setModalProgramYear] = useState<string>(String(currentYear)),
    [deleting, setDeleting] = useState<any>(null);
  const debounced = useDebounced(search);
  const q = useQuery({
    queryKey: [
      "master",
      kind,
      debounced,
      page,
      isYearFilteredKind ? filterTahun : undefined,
      ["kegiatan", "sub_kegiatan", "indikator"].includes(kind)
        ? filterProgramId
        : undefined,
      ["kegiatan", "sub_kegiatan", "indikator", "seksi"].includes(kind)
        ? filterBidangId
        : undefined,
      ["sub_kegiatan", "indikator"].includes(kind)
        ? filterKegiatanId
        : undefined,
      kind === "sub_kegiatan" ? filterSumberDana : undefined,
    ],
    queryFn: () =>
      api(
        `/master/${kind}?${queryString({
          search: debounced,
          page,
          ...(isYearFilteredKind && filterTahun !== "all"
            ? { tahun: filterTahun }
            : {}),
          ...(["kegiatan", "sub_kegiatan", "indikator"].includes(kind) &&
          filterProgramId !== "all"
            ? { programId: filterProgramId }
            : {}),
          ...(["kegiatan", "sub_kegiatan", "indikator", "seksi"].includes(kind) &&
          filterBidangId !== "all"
            ? { bidangId: filterBidangId }
            : {}),
          ...(["sub_kegiatan", "indikator"].includes(kind) &&
          filterKegiatanId !== "all"
            ? { kegiatanId: filterKegiatanId }
            : {}),
          ...(kind === "sub_kegiatan" && filterSumberDana !== "all"
            ? { sumberDana: filterSumberDana }
            : {}),
        })}`,
      ),
    enabled: !!c && !!user?.permissions.includes(`master_${kind}`),
  });
  const opts = useQuery({
    queryKey: ["options"],
    queryFn: () => api("/options"),
  });

  const yearMaps = useMemo(() => {
    const programYear = new Map<string, number>();
    (opts.data?.program ?? []).forEach((p: any) => {
      if (typeof p.tahun === "number") programYear.set(p.id, p.tahun);
    });
    const kegiatanYear = new Map<string, number>();
    (opts.data?.kegiatan ?? []).forEach((k: any) => {
      const yr = programYear.get(k.programId);
      if (yr !== undefined) kegiatanYear.set(k.id, yr);
    });
    const subKegiatanYear = new Map<string, number>();
    (opts.data?.sub_kegiatan ?? []).forEach((sk: any) => {
      const yr = kegiatanYear.get(sk.kegiatanId);
      if (yr !== undefined) subKegiatanYear.set(sk.id, yr);
    });
    return { programYear, kegiatanYear, subKegiatanYear };
  }, [opts.data?.program, opts.data?.kegiatan, opts.data?.sub_kegiatan]);

  const yearOptions = useMemo(() => {
    const yearsSet = new Set<number>([currentYear]);
    (opts.data?.program ?? []).forEach((p: any) => {
      if (typeof p.tahun === "number") yearsSet.add(p.tahun);
    });
    yearsSet.add(currentYear + 1);
    yearsSet.add(currentYear - 1);

    const otherYears = Array.from(yearsSet)
      .filter((y) => y !== currentYear)
      .sort((a, b) => b - a);
    const orderedYears = [currentYear, ...otherYears];

    return orderedYears.map((yr) => ({
      id: String(yr),
      label: yr === currentYear ? `Tahun ${yr}` : `Tahun ${yr}`,
    }));
  }, [opts.data?.program, currentYear]);

  const availablePrograms = useMemo(() => {
    const all = opts.data?.program ?? [];
    if (filterTahun === "all") return all;
    return all.filter((p: any) => String(p.tahun) === filterTahun);
  }, [opts.data?.program, filterTahun]);

  const availableKegiatans = useMemo(() => {
    let all = opts.data?.kegiatan ?? [];
    if (filterTahun !== "all") {
      const allowedProgIds = new Set(availablePrograms.map((p: any) => p.id));
      all = all.filter((k: any) => allowedProgIds.has(k.programId));
    }
    if (filterProgramId !== "all") {
      all = all.filter((k: any) => k.programId === filterProgramId);
    }
    if (filterBidangId !== "all") {
      all = all.filter((k: any) => {
        const bIds = [
          k.bidangId,
          ...(k.bidangs?.map((b: any) => b.bidangId || b.id) ?? []),
        ];
        return bIds.includes(filterBidangId);
      });
    }
    return all;
  }, [
    opts.data?.kegiatan,
    availablePrograms,
    filterTahun,
    filterProgramId,
    filterBidangId,
  ]);
  const invalidate = () => {
    client.invalidateQueries({ queryKey: ["master"] });
    client.invalidateQueries({ queryKey: ["options"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
    client.invalidateQueries({ queryKey: ["capaian"] });
  };
  const save = useMutation({
    mutationFn: () =>
      write(
        `/master/${kind}${editing?.id ? `/${editing.id}` : ""}`,
        form,
        editing?.id ? "PUT" : "POST",
      ),
    onSuccess: () => {
      invalidate();
      setEditing(null);
      toast.success("Data berhasil disimpan.");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () =>
      api(`/master/${kind}/${deleting.id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidate();
      setDeleting(null);
      toast.success("Data berhasil dihapus.");
    },
    onError: (e) => toast.error(e.message),
  });
  const impactQuery = useQuery({
    queryKey: ["master-impact", kind, deleting?.id],
    queryFn: () => api(`/master/${kind}/${deleting.id}/impact`),
    enabled: !!deleting?.id,
  });
  const syncBidang = useMutation({
    mutationFn: () => write("/master/bidang/sync-simpeg", {}, "POST"),
    onSuccess: (data: any) => {
      invalidate();
      toast.success(
        data?.message || "Data bidang berhasil disinkronkan dari SIMPEG.",
      );
    },
    onError: (e: any) =>
      toast.error(e.message || "Gagal sinkronisasi data dari SIMPEG."),
  });
  const syncKecamatan = useMutation({
    mutationFn: () => write("/master/kecamatan/sync-egov", {}, "POST"),
    onSuccess: (data: any) => {
      invalidate();
      toast.success(
        data?.message || "Data kecamatan berhasil disinkronkan dari E-Gov.",
      );
    },
    onError: (e: any) =>
      toast.error(e.message || "Gagal sinkronisasi data dari E-Gov."),
  });
  const syncFaskes = useMutation({
    mutationFn: () => write("/master/faskes/sync-simpeg", {}, "POST"),
    onSuccess: (data: any) => {
      invalidate();
      toast.success(
        data?.message || "Data faskes berhasil disinkronkan dari SIMPEG.",
      );
    },
    onError: (e: any) =>
      toast.error(e.message || "Gagal sinkronisasi data dari SIMPEG."),
  });
  const syncSeksi = useMutation({
    mutationFn: () => write("/master/seksi/sync-simpeg", {}, "POST"),
    onSuccess: (data: any) => {
      invalidate();
      toast.success(
        data?.message || "Data seksi teknis berhasil disinkronkan dari SIMPEG.",
      );
    },
    onError: (e: any) =>
      toast.error(e.message || "Gagal sinkronisasi data dari SIMPEG."),
  });

  if (!c) return <p>Master tidak ditemukan.</p>;
  const edit = (row: any) => {
    const rowProgramYear =
      kind === "kegiatan"
        ? (row?.program?.tahun ?? yearMaps.programYear.get(row?.programId))
        : kind === "sub_kegiatan"
          ? (row?.kegiatan?.program?.tahun ??
             yearMaps.kegiatanYear.get(row?.kegiatanId))
          : kind === "indikator"
            ? (row?.subKegiatan?.kegiatan?.program?.tahun ??
               yearMaps.subKegiatanYear.get(row?.subKegiatanId))
            : undefined;
    setModalProgramYear(
      rowProgramYear
        ? String(rowProgramYear)
        : filterTahun !== "all"
          ? filterTahun
          : String(currentYear),
    );
    setForm(
      Object.fromEntries(
        c.fields.map((f) => [
          f.key,
          row?.[f.key] ??
            (f.key === "seksiIds"
              ? (row?.seksi?.map((s: any) => s.seksiId || s.seksi?.id || s.id) ?? [])
              : f.key === "bidangIds"
                ? (row?.bidangs?.map((b: any) => b.bidangId || b.bidang?.id || b.id) ??
                   row?.bidang?.map((b: any) => b.bidangId || b.bidang?.id || b.id) ??
                   (row?.bidangId ? [row.bidangId] : []))
                : (f.default ??
                  (f.type === "boolean"
                    ? false
                    : f.type === "multi"
                      ? []
                      : null))),
        ]),
      ),
    );
    setEditing(row || {});
  };

  const columns: ColumnDef<any, any>[] =
    kind === "bidang"
      ? [
          {
            accessorKey: "kodeBidang",
            header: "Kode Bidang",
            cell: ({ getValue }) => (
              <Badge variant="outline" className="font-mono text-xs px-2 py-0.5">
                {String(getValue() || "—")}
              </Badge>
            ),
          },
          {
            accessorKey: "namaBidang",
            header: "Nama Bidang / Penanggung Jawab",
            cell: ({ row }) => (
              <div className="font-medium text-foreground">
                {row.original.namaBidang}
              </div>
            ),
          },
          {
            accessorKey: "kepalaBidang",
            header: "Kepala Bidang / Pejabat SIMPEG",
            cell: ({ getValue }) => (
              <div className="text-xs text-muted-foreground font-medium">
                {String(getValue() || "—")}
              </div>
            ),
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : kind === "kecamatan"
      ? [
          {
            accessorKey: "kodeKecamatan",
            header: "Kode Wilayah",
            cell: ({ getValue }) => (
              <Badge variant="outline" className="font-mono text-xs px-2 py-0.5">
                {String(getValue() || "—")}
              </Badge>
            ),
          },
          {
            accessorKey: "namaKecamatan",
            header: "Nama Kecamatan",
            cell: ({ row }) => (
              <div className="font-semibold text-foreground tracking-wide">
                {row.original.namaKecamatan}
              </div>
            ),
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : kind === "faskes"
      ? [
          {
            accessorKey: "namaFaskes",
            header: "Nama Fasilitas Kesehatan",
            cell: ({ row }) => (
              <div>
                <div className="font-semibold text-foreground">
                  {row.original.namaFaskes}
                </div>
                {row.original.alamat && (
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {row.original.alamat}
                  </p>
                )}
              </div>
            ),
          },
          {
            accessorKey: "jenisFaskes",
            header: "Jenis Faskes",
            cell: ({ getValue }) => {
              const val = String(getValue() || "PUSKESMAS");
              return (
                <Badge
                  variant="outline"
                  className={
                    val === "RUMAH_SAKIT"
                      ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20"
                      : "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                  }
                >
                  {val === "RUMAH_SAKIT"
                    ? "Rumah Sakit"
                    : val === "PUSKESMAS"
                      ? "Puskesmas"
                      : val}
                </Badge>
              );
            },
          },
          {
            accessorKey: "kecamatan",
            header: "Wilayah Kecamatan",
            cell: ({ row }) => {
              const kecName =
                row.original.kecamatan?.namaKecamatan ||
                opts.data?.kecamatan?.find(
                  (k: any) => k.id === row.original.kecamatanId,
                )?.namaKecamatan ||
                "—";
              return (
                <div className="text-xs font-medium text-foreground">
                  Kec. {kecName}
                </div>
              );
            },
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : kind === "seksi"
      ? [
          {
            accessorKey: "kodeSeksi",
            header: "Kode Seksi",
            cell: ({ getValue }) => (
              <Badge variant="outline" className="font-mono text-xs px-2 py-0.5">
                {String(getValue() || "—")}
              </Badge>
            ),
          },
          {
            accessorKey: "namaSeksi",
            header: "Nama Seksi / Sub Bagian",
            cell: ({ row }) => (
              <div className="font-semibold text-foreground">
                {row.original.namaSeksi}
              </div>
            ),
          },
          {
            accessorKey: "bidang",
            header: "Bidang Pengampu",
            cell: ({ row }) => {
              const bName =
                row.original.bidang?.namaBidang ||
                opts.data?.bidang?.find(
                  (b: any) => b.id === row.original.bidangId,
                )?.namaBidang ||
                "—";
              return (
                <Badge
                  variant="outline"
                  className="bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20 text-xs"
                >
                  {bName}
                </Badge>
              );
            },
          },
          {
            accessorKey: "kepalaSeksi",
            header: "Kepala Seksi / Pejabat",
            cell: ({ getValue }) => (
              <div className="text-xs text-muted-foreground font-medium">
                {String(getValue() || "—")}
              </div>
            ),
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : kind === "kegiatan"
      ? [
          {
            accessorKey: "kodeKegiatan",
            header: "Kode Kegiatan",
            cell: ({ getValue }) => (
              <Badge variant="outline" className="font-mono text-xs px-2 py-0.5">
                {String(getValue() || "—")}
              </Badge>
            ),
          },
          {
            accessorKey: "namaKegiatan",
            header: "Nama Kegiatan",
            cell: ({ row }) => (
              <div>
                <div className="font-semibold text-foreground">
                  {row.original.namaKegiatan}
                </div>
                {row.original.program && (
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Program: {row.original.program.namaProgram}
                  </p>
                )}
              </div>
            ),
          },
          {
            accessorKey: "bidang",
            header: "Bidang Pengampu",
            cell: ({ row }) => {
              const bList: any[] = [];
              if (row.original.bidangs && row.original.bidangs.length > 0) {
                row.original.bidangs.forEach((kb: any) => {
                  const b =
                    kb.bidang ||
                    opts.data?.bidang?.find((item: any) => item.id === kb.bidangId);
                  if (b && !bList.some((existing) => existing.id === b.id)) {
                    bList.push(b);
                  }
                });
              }
              if (bList.length === 0 && (row.original.bidang || row.original.bidangId)) {
                const b =
                  row.original.bidang ||
                  opts.data?.bidang?.find(
                    (item: any) => item.id === row.original.bidangId,
                  );
                if (b) bList.push(b);
              }
              if (bList.length === 0) {
                return <span className="text-xs text-muted-foreground">—</span>;
              }
              return (
                <div className="flex flex-wrap gap-1">
                  {bList.map((b: any) => (
                    <Badge
                      key={b.id}
                      variant="outline"
                      className="bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/20 text-xs font-medium"
                    >
                      {b.namaBidang}
                    </Badge>
                  ))}
                </div>
              );
            },
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : kind === "sub_kegiatan"
      ? [
          {
            accessorKey: "kodeSubKegiatan",
            header: "Kode Sub Kegiatan",
            cell: ({ getValue }) => (
              <Badge variant="outline" className="font-mono text-xs px-2 py-0.5">
                {String(getValue() || "—")}
              </Badge>
            ),
          },
          {
            accessorKey: "namaSubKegiatan",
            header: "Nama Sub Kegiatan",
            cell: ({ row }) => (
              <div>
                <div className="font-semibold text-foreground">
                  {row.original.namaSubKegiatan}
                </div>
                {row.original.kegiatan && (
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Kegiatan: {row.original.kegiatan.namaKegiatan}
                  </p>
                )}
              </div>
            ),
          },
          {
            accessorKey: "sumberDana",
            header: "Sumber Dana",
            cell: ({ getValue }) => {
              const raw = String(getValue() || "").trim();
              const list = raw
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
              if (!list.length) {
                return (
                  <span className="text-xs text-muted-foreground italic">—</span>
                );
              }
              return (
                <div className="flex flex-wrap gap-1">
                  {list.map((sd) => (
                    <Badge key={sd} variant="outline" className="text-[11px]">
                      {sd}
                    </Badge>
                  ))}
                </div>
              );
            },
          },
          {
            accessorKey: "seksi",
            header: "Seksi Pelaksana",
            cell: ({ row }) => {
              const seksis =
                row.original.seksi?.map((s: any) => s.seksi?.namaSeksi || s.namaSeksi) || [];
              if (seksis.length === 0) {
                return (
                  <span className="text-xs text-muted-foreground italic">
                    Belum ditentukan
                  </span>
                );
              }
              return (
                <div className="flex flex-wrap gap-1 max-w-xs">
                  {seksis.map((nama: string, idx: number) => (
                    <Badge
                      key={idx}
                      variant="outline"
                      className="text-[10px] bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/20"
                    >
                      {nama}
                    </Badge>
                  ))}
                </div>
              );
            },
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : kind === "indikator"
      ? [
          {
            accessorKey: "namaIndikator",
            header: "Nama Indikator",
            cell: ({ row }) => (
              <div>
                <div className="font-semibold text-foreground">
                  {row.original.namaIndikator}
                </div>
                {row.original.subKegiatan && (
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Sub Kegiatan: {row.original.subKegiatan.namaSubKegiatan}
                  </p>
                )}
                {row.original.batasTanggalInput != null && (
                  <Badge
                    variant="outline"
                    className="mt-1 text-[10px] px-1.5 py-0 h-5 bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30 font-medium"
                  >
                    Batas input tgl {row.original.batasTanggalInput}
                  </Badge>
                )}
              </div>
            ),
          },
          {
            accessorKey: "kategoriIndikator",
            header: "Kategori",
            cell: ({ getValue }) => {
              const val = String(getValue() || "SPM");
              return (
                <Badge
                  variant="outline"
                  className={
                    val === "SPM"
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20 font-bold"
                      : "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20"
                  }
                >
                  {val}
                </Badge>
              );
            },
          },
          {
            accessorKey: "satuan",
            header: "Satuan",
            cell: ({ row }) => (
              <span className="text-xs font-mono">
                {row.original.satuan?.namaSatuan || "—"}
              </span>
            ),
          },
          {
            accessorKey: "seksi",
            header: "Seksi Penanggung Jawab",
            cell: ({ row }) => {
              const seksis =
                row.original.seksi?.map((s: any) => s.seksi?.namaSeksi || s.namaSeksi) || [];
              if (seksis.length === 0) {
                // Fallback ke bidang jika data lama
                const bidangs = row.original.bidang?.map((b: any) => b.bidang?.namaBidang) || [];
                return bidangs.length > 0 ? (
                  <span className="text-xs text-muted-foreground">
                    Bidang: {bidangs.join(", ")}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground italic">—</span>
                );
              }
              return (
                <div className="flex flex-wrap gap-1 max-w-xs">
                  {seksis.map((nama: string, idx: number) => (
                    <Badge
                      key={idx}
                      variant="outline"
                      className="text-[10px] bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20"
                    >
                      {nama}
                    </Badge>
                  ))}
                </div>
              );
            },
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : kind === "program"
      ? [
          {
            accessorKey: "kodeProgram",
            header: "Kode Program",
            cell: ({ getValue }) => (
              <Badge variant="outline" className="font-mono text-xs px-2 py-0.5">
                {String(getValue() || "—")}
              </Badge>
            ),
          },
          {
            accessorKey: "namaProgram",
            header: "Nama Program",
            cell: ({ row }) => (
              <div className="font-semibold text-foreground">
                {row.original.namaProgram}
              </div>
            ),
          },
          {
            accessorKey: "tahun",
            header: "Tahun Anggaran",
            cell: ({ getValue }) => (
              <Badge
                variant="outline"
                className="bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/20 font-mono text-xs"
              >
                Tahun {String(getValue() || "—")}
              </Badge>
            ),
          },
          {
            accessorKey: "isAksesFaskes",
            header: "Input Keuangan Faskes",
            cell: ({ getValue }) => (
              <Badge
                variant="outline"
                className={
                  getValue()
                    ? "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20 text-[10px]"
                    : "text-muted-foreground text-[10px]"
                }
              >
                {getValue() ? "Diizinkan" : "Tidak"}
              </Badge>
            ),
          },
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1 justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : [
          {
            accessorKey: c.name,
            header: c.title,
            cell: ({ row }) => (
              <div>
                <span className="font-medium">{row.original[c.name]}</span>
                {row.original.tahun && (
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Tahun anggaran {row.original.tahun}
                  </p>
                )}
              </div>
            ),
          },
          ...c.fields
            .filter(
              (f) =>
                f.key !== c.name &&
                f.type !== "textarea" &&
                f.type !== "multi" &&
                !f.key.endsWith("Id") &&
                f.key !== "tahun" &&
                !f.key.startsWith("threshold"),
            )
            .slice(0, 3)
            .map((f) => ({
              accessorKey: f.key,
              header: f.label,
              cell: ({ getValue }: any) =>
                typeof getValue() === "boolean" ? (
                  <Badge variant="outline">
                    {getValue() ? "Diizinkan" : "Tidak"}
                  </Badge>
                ) : (
                  String(getValue() ?? "—")
                ),
            })),
          {
            id: "actions",
            header: "Tindakan",
            cell: ({ row }) => (
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${row.original[c.name]}`}
                  onClick={() => edit(row.original)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                {user?.role === "ADMIN_DINKES" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus ${row.original[c.name]}`}
                    onClick={() => setDeleting(row.original)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ),
          },
        ];

  return (
    <>
      <div className="flex justify-between items-start mb-6 gap-4">
        <div>
          <p className="eyebrow mb-2">DATA MASTER</p>
          <h1 className="page-heading">{c.title}</h1>
          <p className="page-description">{c.description}</p>
        </div>
        <div className="flex items-center gap-2">
          {kind === "bidang" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncBidang.mutate()}
              disabled={syncBidang.isPending}
              className="gap-1.5"
            >
              <RefreshCw
                className={`size-3.5 ${
                  syncBidang.isPending ? "animate-spin" : ""
                }`}
              />
              <span>Sinkronkan dari SIMPEG</span>
            </Button>
          )}
          {kind === "kecamatan" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncKecamatan.mutate()}
              disabled={syncKecamatan.isPending}
              className="gap-1.5"
            >
              <RefreshCw
                className={`size-3.5 ${
                  syncKecamatan.isPending ? "animate-spin" : ""
                }`}
              />
              <span>Sinkronkan dari E-Gov</span>
            </Button>
          )}
          {kind === "seksi" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncSeksi.mutate()}
              disabled={syncSeksi.isPending}
              className="gap-1.5"
            >
              <RefreshCw
                className={`size-3.5 ${
                  syncSeksi.isPending ? "animate-spin" : ""
                }`}
              />
              <span>Sinkronkan dari SIMPEG</span>
            </Button>
          )}
          {kind === "faskes" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncFaskes.mutate()}
              disabled={syncFaskes.isPending}
              className="gap-1.5"
            >
              <RefreshCw
                className={`size-3.5 ${
                  syncFaskes.isPending ? "animate-spin" : ""
                }`}
              />
              <span>Sinkronkan dari SIMPEG</span>
            </Button>
          )}
          <Button onClick={() => edit(null)} size="sm">
            <Plus className="size-4" />
            Tambah data
          </Button>
        </div>
      </div>

      {kind === "seksi" && (
        <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 mb-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Database className="size-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
          <span>
            Data seksi dan sub bagian teknis terintegrasi dengan SIMPEG Konawe Selatan.
          </span>
        </div>
      )}

      {kind === "seksi" && (
        <div className="rounded-xl border bg-card p-3.5 mb-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3 pb-2 border-b">
            <div className="flex items-center gap-2">
              <Filter className="size-4 text-primary" />
              <span className="text-xs font-semibold text-foreground tracking-tight">
                Filter & Pencarian Seksi
              </span>
            </div>
            <div className="flex items-center gap-3">
              {(filterBidangId !== "all" || search) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilterBidangId("all");
                    setSearch("");
                    setPage(1);
                  }}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive gap-1"
                >
                  <FilterX className="size-3.5" />
                  <span>Reset Filter</span>
                </Button>
              )}
              <span className="text-xs text-muted-foreground font-medium">
                {q.data?.total ?? 0} data
              </span>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="w-full sm:w-72">
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Building2 className="size-3.5 text-muted-foreground" />
                <span>Bidang Pengampu</span>
              </Label>
              <SearchableCombobox
                id="filter-bidang-seksi"
                value={filterBidangId}
                onValueChange={(val) => {
                  setFilterBidangId(val);
                  setPage(1);
                }}
                items={(opts.data?.bidang ?? []).map((b: any) => ({
                  id: b.id,
                  label: b.namaBidang,
                }))}
                placeholder="Semua Bidang"
                allLabel="Semua Bidang"
                searchPlaceholder="Cari nama bidang..."
                emptyText="Bidang tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div className="w-full sm:max-w-sm">
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Search className="size-3.5 text-muted-foreground" />
                <span>Cari Seksi / Sub Bagian</span>
              </Label>
              <div className="relative w-full">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  aria-label="Cari seksi"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari kode atau nama seksi…"
                  className="pl-9 bg-background h-9 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {kind === "bidang" && (
        <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 p-3.5 mb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
              <Database className="size-4" />
            </div>
            <div>
              <p className="font-semibold text-foreground">
                Terintegrasi Langsung dengan SIMPEG Konawe Selatan
              </p>
              <p className="text-muted-foreground mt-0.5 leading-relaxed">
                Data Bidang dan Sekretariat otomatis diambil dari struktur
                jabatan Dinas Kesehatan di database SIMPEG beserta data pejabat
                terkini.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncBidang.mutate()}
            disabled={syncBidang.isPending}
            className="shrink-0 h-8 gap-1.5 text-xs bg-background"
          >
            <RefreshCw
              className={`size-3.5 ${
                syncBidang.isPending ? "animate-spin" : ""
              }`}
            />
            <span>Perbarui dari SIMPEG</span>
          </Button>
        </div>
      )}

      {/* {kind === "kecamatan" && (
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5 mb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Database className="size-4" />
            </div>
            <div>
              <p className="font-semibold text-foreground">
                Terintegrasi Langsung dengan E-Gov Konawe Selatan
              </p>
              <p className="text-muted-foreground mt-0.5 leading-relaxed">
                Data 25 wilayah kecamatan se-Kabupaten Konawe Selatan diambil langsung dari database E-Gov (tabel master_kecamatan).
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncKecamatan.mutate()}
            disabled={syncKecamatan.isPending}
            className="shrink-0 h-8 gap-1.5 text-xs bg-background"
          >
            <RefreshCw
              className={`size-3.5 ${
                syncKecamatan.isPending ? "animate-spin" : ""
              }`}
            />
            <span>Perbarui dari E-Gov</span>
          </Button>
        </div>
      )} */}
      {kind === "program" && (
        <div className="rounded-xl border bg-card p-3.5 mb-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3 pb-2 border-b">
            <div className="flex items-center gap-2">
              <Filter className="size-4 text-primary" />
              <span className="text-xs font-semibold text-foreground tracking-tight">
                Filter & Pencarian Program
              </span>
            </div>
            <div className="flex items-center gap-3">
              {(filterTahun !== String(currentYear) || search) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilterTahun(String(currentYear));
                    setSearch("");
                    setPage(1);
                  }}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive gap-1"
                >
                  <FilterX className="size-3.5" />
                  <span>Reset Filter</span>
                </Button>
              )}
              <span className="text-xs text-muted-foreground font-medium">
                {q.data?.total ?? 0} data
              </span>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="w-full sm:w-64">
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Calendar className="size-3.5 text-muted-foreground" />
                <span>Tahun Anggaran</span>
              </Label>
              <SearchableCombobox
                id="filter-tahun"
                value={filterTahun}
                onValueChange={(val) => {
                  setFilterTahun(val);
                  setPage(1);
                }}
                items={yearOptions}
                placeholder="Pilih Tahun"
                allLabel="Semua Tahun"
                searchPlaceholder="Cari tahun anggaran..."
                emptyText="Tahun tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div className="w-full sm:max-w-sm">
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Search className="size-3.5 text-muted-foreground" />
                <span>Cari Program</span>
              </Label>
              <div className="relative w-full">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  aria-label="Cari program"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari kode atau nama program…"
                  className="pl-9 bg-background h-9 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {kind === "kegiatan" && (
        <div className="rounded-xl border bg-card p-3.5 mb-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3 pb-2 border-b">
            <div className="flex items-center gap-2">
              <Filter className="size-4 text-primary" />
              <span className="text-xs font-semibold text-foreground tracking-tight">
                Filter & Pencarian Kegiatan
              </span>
            </div>
            <div className="flex items-center gap-3">
              {(filterTahun !== String(currentYear) ||
                filterProgramId !== "all" ||
                filterBidangId !== "all" ||
                search) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilterTahun(String(currentYear));
                    setFilterProgramId("all");
                    setFilterBidangId("all");
                    setSearch("");
                    setPage(1);
                  }}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive gap-1"
                >
                  <FilterX className="size-3.5" />
                  <span>Reset Filter</span>
                </Button>
              )}
              <span className="text-xs text-muted-foreground font-medium">
                {q.data?.total ?? 0} data
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Calendar className="size-3.5 text-muted-foreground" />
                <span>Tahun Anggaran</span>
              </Label>
              <SearchableCombobox
                id="filter-tahun-kegiatan"
                value={filterTahun}
                onValueChange={(val) => {
                  setFilterTahun(val);
                  setFilterProgramId("all");
                  setPage(1);
                }}
                items={yearOptions}
                placeholder="Pilih Tahun"
                allLabel="Semua Tahun"
                searchPlaceholder="Cari tahun anggaran..."
                emptyText="Tahun tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Layers3 className="size-3.5 text-muted-foreground" />
                <span>Program</span>
              </Label>
              <SearchableCombobox
                id="filter-program"
                value={filterProgramId}
                onValueChange={(val) => {
                  setFilterProgramId(val);
                  setPage(1);
                }}
                items={availablePrograms.map((p: any) => ({
                  id: p.id,
                  label: optionLabel(p),
                }))}
                placeholder="Semua Program"
                allLabel="Semua Program"
                searchPlaceholder="Cari kode atau nama program..."
                emptyText="Program tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Building2 className="size-3.5 text-muted-foreground" />
                <span>Bidang Pengampu / Penanggung Jawab</span>
              </Label>
              <SearchableCombobox
                id="filter-bidang"
                value={filterBidangId}
                onValueChange={(val) => {
                  setFilterBidangId(val);
                  setPage(1);
                }}
                items={(opts.data?.bidang ?? []).map((b: any) => ({
                  id: b.id,
                  label: b.namaBidang,
                }))}
                placeholder="Semua Bidang"
                allLabel="Semua Bidang"
                searchPlaceholder="Cari nama bidang..."
                emptyText="Bidang tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Search className="size-3.5 text-muted-foreground" />
                <span>Cari Kegiatan</span>
              </Label>
              <div className="relative w-full">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  aria-label="Cari kegiatan"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari kode atau nama kegiatan…"
                  className="pl-9 bg-background h-9 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {kind === "sub_kegiatan" && (
        <div className="rounded-xl border bg-card p-3.5 mb-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3 pb-2 border-b">
            <div className="flex items-center gap-2">
              <Filter className="size-4 text-primary" />
              <span className="text-xs font-semibold text-foreground tracking-tight">
                Filter & Pencarian Sub Kegiatan
              </span>
            </div>
            <div className="flex items-center gap-3">
              {(filterTahun !== String(currentYear) ||
                filterProgramId !== "all" ||
                filterKegiatanId !== "all" ||
                filterBidangId !== "all" ||
                filterSumberDana !== "all" ||
                search) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilterTahun(String(currentYear));
                    setFilterProgramId("all");
                    setFilterKegiatanId("all");
                    setFilterBidangId("all");
                    setFilterSumberDana("all");
                    setSearch("");
                    setPage(1);
                  }}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive gap-1"
                >
                  <FilterX className="size-3.5" />
                  <span>Reset Filter</span>
                </Button>
              )}
              <span className="text-xs text-muted-foreground font-medium">
                {q.data?.total ?? 0} data
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Calendar className="size-3.5 text-muted-foreground" />
                <span>Tahun Anggaran</span>
              </Label>
              <SearchableCombobox
                id="filter-tahun-sub"
                value={filterTahun}
                onValueChange={(val) => {
                  setFilterTahun(val);
                  setFilterProgramId("all");
                  setFilterKegiatanId("all");
                  setPage(1);
                }}
                items={yearOptions}
                placeholder="Pilih Tahun"
                allLabel="Semua Tahun"
                searchPlaceholder="Cari tahun anggaran..."
                emptyText="Tahun tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Building2 className="size-3.5 text-muted-foreground" />
                <span>Bidang</span>
              </Label>
              <SearchableCombobox
                id="filter-bidang-sub"
                value={filterBidangId}
                onValueChange={(val) => {
                  setFilterBidangId(val);
                  setFilterKegiatanId("all");
                  setPage(1);
                }}
                items={(opts.data?.bidang ?? []).map((b: any) => ({
                  id: b.id,
                  label: optionLabel(b),
                }))}
                placeholder="Semua Bidang"
                allLabel="Semua Bidang"
                searchPlaceholder="Cari bidang..."
                emptyText="Bidang tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Layers3 className="size-3.5 text-muted-foreground" />
                <span>Program</span>
              </Label>
              <SearchableCombobox
                id="filter-program-sub"
                value={filterProgramId}
                onValueChange={(val) => {
                  setFilterProgramId(val);
                  setFilterKegiatanId("all");
                  setPage(1);
                }}
                items={availablePrograms.map((p: any) => ({
                  id: p.id,
                  label: optionLabel(p),
                }))}
                placeholder="Semua Program"
                allLabel="Semua Program"
                searchPlaceholder="Cari program..."
                emptyText="Program tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Building2 className="size-3.5 text-muted-foreground" />
                <span>Kegiatan</span>
              </Label>
              <SearchableCombobox
                id="filter-kegiatan-sub"
                value={filterKegiatanId}
                onValueChange={(val) => {
                  setFilterKegiatanId(val);
                  setPage(1);
                }}
                items={availableKegiatans.map((k: any) => ({
                  id: k.id,
                  label: optionLabel(k),
                }))}
                placeholder="Semua Kegiatan"
                allLabel="Semua Kegiatan"
                searchPlaceholder="Cari kegiatan..."
                emptyText="Kegiatan tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Layers3 className="size-3.5 text-muted-foreground" />
                <span>Sumber Dana</span>
              </Label>
              <SearchableCombobox
                id="filter-sumber-dana-sub"
                value={filterSumberDana}
                onValueChange={(val) => {
                  setFilterSumberDana(val);
                  setPage(1);
                }}
                items={(opts.data?.sumber_dana ?? []).map((sd: any) => ({
                  id: sd.namaSumberDana,
                  label: sd.namaSumberDana,
                }))}
                placeholder="Semua Sumber Dana"
                allLabel="Semua Sumber Dana"
                searchPlaceholder="Cari sumber dana..."
                emptyText="Sumber dana tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Search className="size-3.5 text-muted-foreground" />
                <span>Cari Sub Kegiatan</span>
              </Label>
              <div className="relative w-full">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  aria-label="Cari sub kegiatan"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari kode atau nama sub kegiatan…"
                  className="pl-9 bg-background h-9 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {kind === "indikator" && (
        <div className="rounded-xl border bg-card p-3.5 mb-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3 pb-2 border-b">
            <div className="flex items-center gap-2">
              <Filter className="size-4 text-primary" />
              <span className="text-xs font-semibold text-foreground tracking-tight">
                Filter & Pencarian Indikator
              </span>
            </div>
            <div className="flex items-center gap-3">
              {(filterTahun !== String(currentYear) ||
                filterProgramId !== "all" ||
                filterBidangId !== "all" ||
                filterKegiatanId !== "all" ||
                search) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilterTahun(String(currentYear));
                    setFilterProgramId("all");
                    setFilterBidangId("all");
                    setFilterKegiatanId("all");
                    setSearch("");
                    setPage(1);
                  }}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive gap-1"
                >
                  <FilterX className="size-3.5" />
                  <span>Reset Filter</span>
                </Button>
              )}
              <span className="text-xs text-muted-foreground font-medium">
                {q.data?.total ?? 0} data
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Calendar className="size-3.5 text-muted-foreground" />
                <span>Tahun Anggaran</span>
              </Label>
              <SearchableCombobox
                id="filter-tahun-ind"
                value={filterTahun}
                onValueChange={(val) => {
                  setFilterTahun(val);
                  setFilterProgramId("all");
                  setFilterKegiatanId("all");
                  setPage(1);
                }}
                items={yearOptions}
                placeholder="Pilih Tahun"
                allLabel="Semua Tahun"
                searchPlaceholder="Cari tahun anggaran..."
                emptyText="Tahun tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Layers3 className="size-3.5 text-muted-foreground" />
                <span>Program</span>
              </Label>
              <SearchableCombobox
                id="filter-program-ind"
                value={filterProgramId}
                onValueChange={(val) => {
                  setFilterProgramId(val);
                  setPage(1);
                }}
                items={availablePrograms.map((p: any) => ({
                  id: p.id,
                  label: optionLabel(p),
                }))}
                placeholder="Semua Program"
                allLabel="Semua Program"
                searchPlaceholder="Cari program..."
                emptyText="Program tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Building2 className="size-3.5 text-muted-foreground" />
                <span>Bidang Pengampu</span>
              </Label>
              <SearchableCombobox
                id="filter-bidang-ind"
                value={filterBidangId}
                onValueChange={(val) => {
                  setFilterBidangId(val);
                  setPage(1);
                }}
                items={(opts.data?.bidang ?? []).map((b: any) => ({
                  id: b.id,
                  label: b.namaBidang,
                }))}
                placeholder="Semua Bidang"
                allLabel="Semua Bidang"
                searchPlaceholder="Cari nama bidang..."
                emptyText="Bidang tidak ditemukan."
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                <Search className="size-3.5 text-muted-foreground" />
                <span>Cari Indikator</span>
              </Label>
              <div className="relative w-full">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  aria-label="Cari indikator"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari nama indikator…"
                  className="pl-9 bg-background h-9 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {!["program", "kegiatan", "sub_kegiatan", "indikator", "seksi"].includes(kind) && (
        <div className="flex items-center justify-between mb-4">
          <div className="relative max-w-sm w-full">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              aria-label="Cari data"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={`Cari ${c.title.toLowerCase()}…`}
              className="pl-9 bg-card"
            />
          </div>
          <span className="text-xs text-muted-foreground">
            {q.data?.total ?? 0} data
          </span>
        </div>
      )}
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : (
        <DataTable data={q.data?.data ?? []} columns={columns} />
      )}
      <div className="flex justify-end items-center gap-3 mt-4 text-xs text-muted-foreground">
        <span>
          Halaman {page} dari {Math.max(1, q.data?.totalPages ?? 1)}
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Halaman sebelumnya"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Halaman berikutnya"
          disabled={page >= (q.data?.totalPages ?? 1)}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <Dialog
        open={editing !== null}
        onOpenChange={(v) => !v && setEditing(null)}
      >
        <DialogContent className="max-h-[90vh] min-w-0 overflow-x-hidden overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editing?.id ? "Edit" : "Tambah"} {c.title.toLowerCase()}
            </DialogTitle>
            <DialogDescription>
              Lengkapi data berikut. Field bertanda * wajib diisi.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const missingField = c.fields.find(
                (field) =>
                  field.required &&
                  (form[field.key] === null ||
                    form[field.key] === undefined ||
                    form[field.key] === "" ||
                    (Array.isArray(form[field.key]) &&
                      form[field.key].length === 0)),
              );
              if (missingField) {
                toast.error(
                  `${missingField.type === "select" || missingField.type === "multi" ? "Pilih" : "Isi"} ${missingField.label.toLowerCase()} terlebih dahulu.`,
                );
                return;
              }
              save.mutate();
            }}
            className="min-w-0 space-y-4"
          >
            {c.fields.map((f) => {
              const usesSearchableRelation =
                (kind === "indikator" && f.key === "subKegiatanId") ||
                (kind === "sub_kegiatan" && f.key === "kegiatanId") ||
                (kind === "kegiatan" && (f.key === "programId" || f.key === "bidangId")) ||
                (kind === "seksi" && f.key === "bidangId");
              const selectLabel = f.label.toLowerCase();

              const isYearScopedParentField =
                (kind === "kegiatan" && f.key === "programId") ||
                (kind === "sub_kegiatan" && f.key === "kegiatanId") ||
                (kind === "indikator" && f.key === "subKegiatanId");
              const getItemYear = (o: any) =>
                f.source === "program"
                  ? o.tahun
                  : f.source === "kegiatan"
                    ? yearMaps.kegiatanYear.get(o.id)
                    : f.source === "sub_kegiatan"
                      ? yearMaps.subKegiatanYear.get(o.id)
                      : undefined;
              const rawRelationItems = opts.data?.[f.source!] ?? [];
              const relationItems =
                isYearScopedParentField && modalProgramYear !== "all"
                  ? rawRelationItems.filter(
                      (o: any) => String(getItemYear(o)) === modalProgramYear,
                    )
                  : rawRelationItems;

              return (
                <div
                  className="field grid min-w-0 max-w-full gap-2"
                  key={f.key}
                >
                  {isYearScopedParentField && (
                    <div className="grid gap-2 mb-2">
                      <Label htmlFor="modal-program-year">Tahun anggaran</Label>
                      <select
                        id="modal-program-year"
                        className="filter-select w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                        value={modalProgramYear}
                        onChange={(e) => {
                          const nextYear = e.target.value;
                          setModalProgramYear(nextYear);
                          const currentParent = rawRelationItems.find(
                            (o: any) => o.id === form[f.key],
                          );
                          if (
                            currentParent &&
                            nextYear !== "all" &&
                            String(getItemYear(currentParent)) !== nextYear
                          ) {
                            setForm({
                              ...form,
                              [f.key]: null,
                              ...(kind === "sub_kegiatan" || kind === "indikator"
                                ? { seksiIds: [] }
                                : {}),
                            });
                          }
                        }}
                      >
                        <option value="all">Semua Tahun</option>
                        {yearOptions.map((y) => (
                          <option key={y.id} value={y.id}>
                            {y.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <Label htmlFor={f.key}>
                    {f.label}
                    {f.required ? " *" : ""}
                  </Label>
                  {f.type === "boolean" ? (
                  <Switch
                    id={f.key}
                    checked={!!form[f.key]}
                    onCheckedChange={(v) => setForm({ ...form, [f.key]: v })}
                  />
                ) : f.type === "multi" ? (
                  <div className="grid gap-3 rounded-lg border p-3">
                    {(() => {
                      let items = opts.data?.[f.source!] || [];

                      // 1. Pada sub_kegiatan: filter seksi yang melekat pada bidang kegiatan terpilih
                      if (kind === "sub_kegiatan" && f.key === "seksiIds") {
                        if (!form.kegiatanId) {
                          return (
                            <p className="text-xs text-amber-600 dark:text-amber-400">
                              Pilih kegiatan terlebih dahulu untuk menampilkan daftar seksi di bawah bidang pengampu terkait.
                            </p>
                          );
                        }
                        const selectedKegiatan = opts.data?.kegiatan?.find(
                          (k: any) => k.id === form.kegiatanId,
                        );
                        const targetBidangIds = [
                          ...(selectedKegiatan?.bidangs?.map(
                            (b: any) => b.bidangId || b.bidang?.id || b.id,
                          ) ?? []),
                          ...(selectedKegiatan?.bidangId
                            ? [selectedKegiatan.bidangId]
                            : []),
                        ];
                        if (targetBidangIds.length > 0) {
                          items = items.filter((s: any) =>
                            targetBidangIds.includes(s.bidangId),
                          );
                        }
                      }

                      // 2. Pada indikator: pilih seksi lagi yang sudah dipilih dari sub kegiatan
                      if (kind === "indikator" && f.key === "seksiIds") {
                        if (!form.subKegiatanId) {
                          return (
                            <p className="text-xs text-amber-600 dark:text-amber-400">
                              Pilih sub kegiatan terlebih dahulu untuk menampilkan seksi pelaksana yang melekat.
                            </p>
                          );
                        }
                        const selectedSub = opts.data?.sub_kegiatan?.find(
                          (sk: any) => sk.id === form.subKegiatanId,
                        );
                        const allowedSeksiIds =
                          selectedSub?.seksi?.map(
                            (s: any) => s.seksiId || s.seksi?.id,
                          ) || [];
                        if (allowedSeksiIds.length > 0) {
                          items = items.filter((s: any) =>
                            allowedSeksiIds.includes(s.id),
                          );
                        } else {
                          return (
                            <p className="text-xs text-amber-600 dark:text-amber-400">
                              Sub kegiatan ini belum memiliki seksi pelaksana yang dicentang. Silakan lengkapi seksi di master sub kegiatan terkait terlebih dahulu.
                            </p>
                          );
                        }
                      }

                      if (!items.length) {
                        return (
                          <p className="text-xs text-muted-foreground">
                            Belum ada pilihan {f.source} yang sesuai.
                          </p>
                        );
                      }

                      const isSumberDanaMulti = f.source === "sumber_dana";
                      const selectedSumberDana = isSumberDanaMulti
                        ? String(form[f.key] || "")
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean)
                        : [];

                      return items.map((o: any) => {
                        const valueKey = isSumberDanaMulti
                          ? o.namaSumberDana
                          : o.id;
                        const checked = isSumberDanaMulti
                          ? selectedSumberDana.includes(valueKey)
                          : (form[f.key] || []).includes(valueKey);
                        return (
                          <label
                            key={o.id}
                            className="flex gap-2 items-center text-xs cursor-pointer select-none"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) => {
                                if (isSumberDanaMulti) {
                                  const next = v
                                    ? Array.from(
                                        new Set([
                                          ...selectedSumberDana,
                                          valueKey,
                                        ]),
                                      )
                                    : selectedSumberDana.filter(
                                        (val) => val !== valueKey,
                                      );
                                  setForm({
                                    ...form,
                                    [f.key]: next.length
                                      ? next.join(", ")
                                      : null,
                                  });
                                } else {
                                  setForm({
                                    ...form,
                                    [f.key]: v
                                      ? [...(form[f.key] || []), valueKey]
                                      : (form[f.key] || []).filter(
                                          (id: string) => id !== valueKey,
                                        ),
                                  });
                                }
                              }}
                            />
                            <span className="font-medium">{optionLabel(o)}</span>
                          </label>
                        );
                      });
                    })()}
                  </div>
                ) : usesSearchableRelation ? (
                  <SearchableCombobox
                    id={f.key}
                    value={form[f.key] || "all"}
                    onValueChange={(value) =>
                      setForm({
                        ...form,
                        [f.key]: value === "all" ? null : value,
                      })
                    }
                    items={relationItems.map((o: any) => ({
                      id: o.id,
                      label: optionLabel(o),
                    }))}
                    placeholder={`Pilih ${selectLabel}`}
                    allLabel={`Pilih ${selectLabel}`}
                    searchPlaceholder={`Cari kode atau nama ${selectLabel}...`}
                    emptyText={`${f.label} tidak ditemukan.`}
                    className="h-10"
                  />
                ) : f.type === "select" ? (
                  <select
                    id={f.key}
                    className="filter-select w-full"
                    required={f.required}
                    value={form[f.key] ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, [f.key]: e.target.value || null })
                    }
                  >
                    <option value="">Pilih {f.label.toLowerCase()}</option>
                    {f.options
                      ? f.options.map((o) => (
                          <option key={o} value={o}>
                            {o.replaceAll("_", " ")}
                          </option>
                        ))
                      : opts.data?.[f.source!]?.map((o: any) => {
                          const optVal =
                            f.source === "sumber_dana"
                              ? o.namaSumberDana
                              : o.id;
                          return (
                            <option key={o.id} value={optVal}>
                              {optionLabel(o)}
                            </option>
                          );
                        })}
                  </select>
                ) : f.type === "textarea" ? (
                  <Textarea
                    id={f.key}
                    required={f.required}
                    value={form[f.key] ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, [f.key]: e.target.value })
                    }
                  />
                ) : (
                  <Input
                    id={f.key}
                    type={f.type === "number" ? "number" : "text"}
                    step={f.step ?? "any"}
                    min={f.min ?? (f.type === "number" ? 0 : undefined)}
                    max={f.max}
                    placeholder={f.placeholder}
                    required={f.required}
                    value={form[f.key] ?? ""}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        [f.key]:
                          f.type === "number"
                            ? e.target.value === ""
                              ? null
                              : Number(e.target.value)
                            : e.target.value,
                      })
                    }
                  />
                  )}
                </div>
              );
            })}
            {save.error && (
              <p className="text-xs text-destructive" role="alert">
                {save.error.message}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                Batal
              </Button>
              <Button disabled={save.isPending}>
                {save.isPending && (
                  <LoaderCircle className="size-4 animate-spin" />
                )}
                Simpan data
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Hapus data ini?</DialogTitle>
            <DialogDescription>
              Anda akan menghapus{" "}
              <span className="font-semibold text-foreground">
                {deleting?.[c.name]}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          {impactQuery.isPending ? (
            <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Memeriksa relasi dan data turunan yang terdampak...
            </div>
          ) : impactQuery.isError ? (
            <p className="text-xs text-destructive">
              Gagal memeriksa data terkait. Pastikan Anda memiliki akses Admin Dinkes.
            </p>
          ) : impactQuery.data?.cascade ? (
            (() => {
              const counts = impactQuery.data.counts || {};
              const samples = impactQuery.data.samples || {};
              const totalRelated =
                (counts.kegiatan || 0) +
                (counts.subKegiatan || 0) +
                (counts.indikator || 0) +
                (counts.capaianKinerja || 0) +
                (counts.capaianKeuangan || 0);

              if (totalRelated === 0) {
                return (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
                    Tidak ada data turunan atau laporan capaian yang terkait. Aman untuk dihapus.
                  </div>
                );
              }

              return (
                <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3.5 text-xs">
                  <p className="font-semibold text-destructive">
                    Peringatan: Menghapus data ini juga akan menghapus permanen data berikut:
                  </p>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-foreground">
                    {counts.kegiatan > 0 && (
                      <li>• <strong>{counts.kegiatan}</strong> Kegiatan</li>
                    )}
                    {counts.subKegiatan > 0 && (
                      <li>• <strong>{counts.subKegiatan}</strong> Sub Kegiatan</li>
                    )}
                    {counts.indikator > 0 && (
                      <li>• <strong>{counts.indikator}</strong> Indikator</li>
                    )}
                    {counts.capaianKinerja > 0 && (
                      <li>• <strong>{counts.capaianKinerja}</strong> Laporan Capaian Kinerja</li>
                    )}
                    {counts.capaianKeuangan > 0 && (
                      <li>• <strong>{counts.capaianKeuangan}</strong> Laporan Capaian Keuangan</li>
                    )}
                  </ul>
                  {samples.kegiatan?.length > 0 && (
                    <div className="space-y-1 border-t border-destructive/20 pt-2">
                      <p className="font-medium text-muted-foreground">Kegiatan terkait:</p>
                      {samples.kegiatan.map((s: string, i: number) => (
                        <p key={i} className="truncate text-foreground">• {s}</p>
                      ))}
                      {counts.kegiatan > samples.kegiatan.length && (
                        <p className="text-muted-foreground">
                          …dan {counts.kegiatan - samples.kegiatan.length} kegiatan lainnya
                        </p>
                      )}
                    </div>
                  )}
                  {samples.subKegiatan?.length > 0 && (
                    <div className="space-y-1 border-t border-destructive/20 pt-2">
                      <p className="font-medium text-muted-foreground">Sub Kegiatan terkait:</p>
                      {samples.subKegiatan.map((s: string, i: number) => (
                        <p key={i} className="truncate text-foreground">• {s}</p>
                      ))}
                      {counts.subKegiatan > samples.subKegiatan.length && (
                        <p className="text-muted-foreground">
                          …dan {counts.subKegiatan - samples.subKegiatan.length} sub kegiatan lainnya
                        </p>
                      )}
                    </div>
                  )}
                  {samples.indikator?.length > 0 && (
                    <div className="space-y-1 border-t border-destructive/20 pt-2">
                      <p className="font-medium text-muted-foreground">Indikator terkait:</p>
                      {samples.indikator.map((s: string, i: number) => (
                        <p key={i} className="truncate text-foreground">• {s}</p>
                      ))}
                      {counts.indikator > samples.indikator.length && (
                        <p className="text-muted-foreground">
                          …dan {counts.indikator - samples.indikator.length} indikator lainnya
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            <p className="text-xs text-muted-foreground">
              Data yang masih digunakan oleh laporan atau master lain tidak dapat dihapus.
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending || impactQuery.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending && (
                <LoaderCircle className="size-4 animate-spin" />
              )}
              Hapus data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
