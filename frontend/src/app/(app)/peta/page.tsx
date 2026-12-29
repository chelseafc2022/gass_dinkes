"use client";

import { useMemo, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import {
  Map as MapIcon,
  Search,
  RotateCcw,
  Layers,
  Loader2,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Activity,
  FlaskConical,
  Clock,
  ArrowUpDown,
  List,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, queryString, number } from "@/lib/api";
import { useAuth } from "@/components/gass/providers";
import type {
  BasemapType,
  DesaMapStat,
  PuskesmasMarker,
} from "@/components/gass/desa/peta-desa-canvas";

const PetaDesaCanvas = dynamic(
  () =>
    import("@/components/gass/desa/peta-desa-canvas").then(
      (m) => m.PetaDesaCanvas,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[520px] flex items-center justify-center bg-muted/40 rounded-xl text-sm text-muted-foreground gap-2">
        <Loader2 className="size-4 animate-spin" />
        Memuat kanvas peta...
      </div>
    ),
  },
);

const MONTH_OPTIONS = [
  { value: "0", label: "Akumulasi (Jan–Des)" },
  { value: "1", label: "Januari" },
  { value: "2", label: "Februari" },
  { value: "3", label: "Maret" },
  { value: "4", label: "April" },
  { value: "5", label: "Mei" },
  { value: "6", label: "Juni" },
  { value: "7", label: "Juli" },
  { value: "8", label: "Agustus" },
  { value: "9", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
];

const KATEGORI_OPTIONS = [
  { value: "ALL", label: "Semua Kategori" },
  { value: "SPM", label: "SPM (Standar Pelayanan Minimal)" },
  { value: "IKK", label: "IKK (Indikator Kinerja Kunci)" },
  { value: "IKU", label: "IKU (Indikator Kinerja Utama)" },
  { value: "INDIKATOR_PROGRAM", label: "Indikator Program" },
];

const SHORT_MONTHS = [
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
];

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Deterministic client-side simulation (does NOT touch the production DB). */
function simulateStats(
  items: DesaMapStat[],
  indikatorSeed: string,
  bulan: number,
): DesaMapStat[] {
  return items.map((d) => {
    const h = hashStr(`${d.kodeDesa}:${indikatorSeed}`);
    const bucket = h % 10;
    // ~10% Belum Input, ~20% Kurang (Merah), ~30% Sedang (Kuning), ~40% Baik (Hijau)
    if (bucket === 0) {
      return {
        ...d,
        realisasi: 0,
        persen: null,
        status: "BELUM",
        bulanan: new Array(12).fill(0),
      };
    }
    const base =
      bucket <= 2
        ? 1 + (h % 4) // Kurang
        : bucket <= 5
          ? 6 + (h % 7) // Sedang
          : 15 + (h % 18); // Baik
    const bulanan = Array.from({ length: 12 }, (_, idx) => {
      const w = (hashStr(`${d.kodeDesa}:${idx}:${indikatorSeed}`) % 5) - 2;
      return Math.max(0, base + w);
    });
    const realisasi =
      bulan > 0 ? bulanan[bulan - 1] : bulanan.reduce((a, b) => a + b, 0);
    const status: DesaMapStat["status"] =
      bucket <= 2 ? "MERAH" : bucket <= 5 ? "KUNING" : "HIJAU";
    return {
      ...d,
      realisasi,
      persen: null,
      status,
      bulanan,
    };
  });
}

export default function PetaCapaianPage() {
  const { user } = useAuth();
  const isOperator = user?.role === "OPERATOR_PUSKESMAS";

  const [tahun, setTahun] = useState("2026");
  const [bulan, setBulan] = useState("0");
  const [kategori, setKategori] = useState("ALL");
  const [indikatorId, setIndikatorId] = useState("");
  const [faskesId, setFaskesId] = useState("ALL");
  const [search, setSearch] = useState("");
  const [basemap, setBasemap] = useState<BasemapType>("satellite");
  const [demoMode, setDemoMode] = useState(true);
  const [listStatus, setListStatus] = useState<
    "ALL" | "MERAH" | "KUNING" | "HIJAU" | "BELUM"
  >("ALL");
  const [listSort, setListSort] = useState<"asc" | "desc" | "name">("asc");
  const [selected, setSelected] = useState<{
    stat: DesaMapStat | null;
    props: any;
  } | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  const optsQuery = useQuery({
    queryKey: ["options"],
    queryFn: () => api("/options"),
    staleTime: 10 * 60_000,
  });

  const geoQuery = useQuery({
    queryKey: ["geojson-desa-konsel"],
    queryFn: async () => {
      const res = await fetch("/maps/desa-konsel.geojson");
      if (!res.ok) throw new Error("Gagal memuat batas desa GeoJSON.");
      return res.json();
    },
    staleTime: Infinity,
  });

  const pkmMarkerQuery = useQuery<PuskesmasMarker[]>({
    queryKey: ["puskesmas-markers-konsel"],
    queryFn: async () => {
      const res = await fetch("/maps/puskesmas-konsel.json");
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: Infinity,
  });

  const mapDataQuery = useQuery({
    queryKey: ["peta-desa", tahun, bulan, indikatorId, faskesId],
    queryFn: () =>
      api(
        `/reports/peta-desa?${queryString({
          tahun,
          bulan,
          indikatorId: indikatorId || undefined,
          faskesId:
            !isOperator && faskesId !== "ALL" ? faskesId : undefined,
        })}`,
      ),
    staleTime: 60_000,
  });

  // Strictly use indicators that exist in the selected year (from backend)
  const allIndicators: any[] = useMemo(() => {
    const raw = mapDataQuery.data?.availableIndikators;
    return Array.isArray(raw) ? raw : [];
  }, [mapDataQuery.data?.availableIndikators]);

  const filteredIndicators: any[] = useMemo(() => {
    if (kategori === "ALL") return allIndicators;
    return allIndicators.filter(
      (i: any) => String(i.kategoriIndikator || "").toUpperCase() === kategori,
    );
  }, [allIndicators, kategori]);

  const activeIndId = useMemo(() => {
    if (
      indikatorId &&
      filteredIndicators.some((i: any) => i.id === indikatorId)
    ) {
      return indikatorId;
    }
    return filteredIndicators[0]?.id || "";
  }, [indikatorId, filteredIndicators]);

  const puskesmasList: any[] = useMemo(() => {
    const raw = optsQuery.data?.faskes ?? [];
    if (!Array.isArray(raw)) return [];
    return raw.filter((f: any) => f.jenisFaskes === "PUSKESMAS");
  }, [optsQuery.data]);

  const selectedFaskesName = useMemo(() => {
    if (isOperator) {
      return (
        puskesmasList.find((f: any) => f.id === user?.faskesId)?.namaFaskes ??
        null
      );
    }
    if (faskesId === "ALL") return null;
    return (
      puskesmasList.find((f: any) => f.id === faskesId)?.namaFaskes ?? null
    );
  }, [isOperator, user?.faskesId, faskesId, puskesmasList]);

  // Apply real DB stats or deterministic client-side simulation mode
  const effectiveStats: DesaMapStat[] = useMemo(() => {
    const raw: DesaMapStat[] = mapDataQuery.data?.data ?? [];
    if (!activeIndId) {
      return raw.map((d) => ({
        ...d,
        realisasi: 0,
        persen: null,
        status: "BELUM",
        bulanan: new Array(12).fill(0),
      }));
    }
    if (demoMode) {
      return simulateStats(raw, activeIndId, Number(bulan) || 0);
    }
    // Real mode: grade relative to average of inputted villages when targetDesa is absent
    const filled = raw.filter((d) => d.realisasi > 0);
    if (filled.length === 0) return raw;
    const avg =
      filled.reduce((acc, d) => acc + d.realisasi, 0) / filled.length;
    return raw.map((d) => {
      if (d.realisasi <= 0) return { ...d, status: "BELUM" };
      if (d.target > 0) return d;
      const ratio = avg > 0 ? d.realisasi / avg : 1;
      return {
        ...d,
        status: ratio >= 0.9 ? "HIJAU" : ratio >= 0.5 ? "KUNING" : "MERAH",
      };
    });
  }, [mapDataQuery.data, demoMode, activeIndId, bulan]);

  const statsByKode = useMemo(() => {
    const m = new Map<string, DesaMapStat>();
    for (const item of effectiveStats) m.set(item.kodeDesa, item);
    return m;
  }, [effectiveStats]);

  const allowedKodes = useMemo(() => {
    const s = new Set<string>();
    for (const item of effectiveStats) s.add(item.kodeDesa);
    return s;
  }, [effectiveStats]);

  const summary = useMemo(() => {
    let hijau = 0,
      kuning = 0,
      merah = 0,
      belum = 0,
      totalRealisasi = 0;
    for (const d of effectiveStats) {
      if (d.status === "HIJAU") hijau++;
      else if (d.status === "KUNING") kuning++;
      else if (d.status === "MERAH") merah++;
      else belum++;
      totalRealisasi += d.realisasi;
    }
    return {
      totalDesa: effectiveStats.length,
      hijau,
      kuning,
      merah,
      belum,
      totalRealisasi,
    };
  }, [effectiveStats]);

  const selectedStat = useMemo(() => {
    const kode = selected?.props?.kodeDesa;
    if (!kode) return null;
    return statsByKode.get(kode) ?? null;
  }, [selected, statsByKode]);

  const handleSelectDesa = useCallback(
    (stat: DesaMapStat | null, props: any) => {
      setSelected({ stat, props });
    },
    [],
  );

  const handleReset = () => {
    setSearch("");
    setBulan("0");
    setKategori("ALL");
    if (!isOperator) setFaskesId("ALL");
    setListStatus("ALL");
    setListSort("asc");
    setSelected(null);
    setFitTrigger((n) => n + 1);
  };

  const filteredListStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = effectiveStats.filter((d) => {
      if (listStatus !== "ALL" && d.status !== listStatus) return false;
      if (!q) return true;
      return (
        d.namaDesa.toLowerCase().includes(q) ||
        d.namaKecamatan.toLowerCase().includes(q) ||
        (d.namaFaskes || "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (listSort === "name") return a.namaDesa.localeCompare(b.namaDesa, "id");
      if (listSort === "desc") return b.realisasi - a.realisasi || a.namaDesa.localeCompare(b.namaDesa, "id");
      // "asc": tampilkan desa terendah yang sudah terisi dulu, lalu belum input
      const aEmpty = a.status === "BELUM" ? 1 : 0;
      const bEmpty = b.status === "BELUM" ? 1 : 0;
      if (aEmpty !== bEmpty) return aEmpty - bEmpty;
      return a.realisasi - b.realisasi || a.namaDesa.localeCompare(b.namaDesa, "id");
    });
  }, [effectiveStats, listStatus, listSort, search]);

  const activePeriodeLabel =
    MONTH_OPTIONS.find((m) => m.value === bulan)?.label || "Akumulasi (Jan–Des)";

  const activeIndName =
    allIndicators.find((i: any) => i.id === activeIndId)?.namaIndikator ||
    "Indikator Kesehatan";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
            Pemetaan Wilayah
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Peta Interaktif Capaian Desa
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Pantau sebaran capaian per desa/kelurahan Kabupaten Konawe Selatan —
            deteksi cepat wilayah yang perlu pendampingan.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 shadow-2xs">
            <FlaskConical className="size-3.5 text-amber-600" />
            <span className="text-xs font-medium">Mode Simulasi</span>
            <Switch checked={demoMode} onCheckedChange={setDemoMode} />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleReset}
            className="gap-1.5"
          >
            <RotateCcw className="size-3.5" />
            Atur Ulang
          </Button>
        </div>
      </div>

      {demoMode && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <FlaskConical className="size-3.5 shrink-0" />
          <span>
            <strong>Data Simulasi (Dummy) aktif</strong> — hanya ditampilkan di
            peta ini untuk contoh monitoring &amp; presentasi,{" "}
            <strong>tidak mengubah database asli</strong>. Matikan sakelar di
            kanan atas untuk kembali ke data riil.
          </span>
        </div>
      )}

      {/* KPI Ringkas */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {[
          {
            label: "Total Desa / Kel.",
            value: summary.totalDesa,
            sub: "Wilayah terpetakan",
            icon: MapIcon,
            card: "bg-card border-border/80",
            num: "text-foreground",
            iconBox: "bg-primary/10 text-primary",
          },
          {
            label: "Baik / Tinggi",
            value: summary.hijau,
            sub: summary.totalDesa > 0 ? `${Math.round((summary.hijau / summary.totalDesa) * 100)}% dari total` : "0%",
            icon: CheckCircle2,
            card: "bg-card border-emerald-500/25",
            num: "text-emerald-700 dark:text-emerald-400",
            iconBox: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
          },
          {
            label: "Sedang",
            value: summary.kuning,
            sub: summary.totalDesa > 0 ? `${Math.round((summary.kuning / summary.totalDesa) * 100)}% dari total` : "0%",
            icon: Activity,
            card: "bg-card border-amber-500/25",
            num: "text-amber-700 dark:text-amber-400",
            iconBox: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
          },
          {
            label: "Kurang (Prioritas)",
            value: summary.merah,
            sub: summary.totalDesa > 0 ? `${Math.round((summary.merah / summary.totalDesa) * 100)}% perlu atensi` : "0%",
            icon: AlertTriangle,
            card: "bg-card border-red-500/25",
            num: "text-red-700 dark:text-red-400",
            iconBox: "bg-red-500/12 text-red-600 dark:text-red-400",
          },
          {
            label: "Belum Input",
            value: summary.belum,
            sub: summary.totalDesa > 0 ? `${Math.round((summary.belum / summary.totalDesa) * 100)}% belum terisi` : "0%",
            icon: Clock,
            card: "bg-card border-slate-300/60 dark:border-slate-700",
            num: "text-slate-700 dark:text-slate-300",
            iconBox: "bg-slate-500/12 text-slate-600 dark:text-slate-400",
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className={`rounded-xl border ${kpi.card} px-4 py-3.5 shadow-2xs flex flex-row items-center justify-between gap-3 transition-shadow hover:shadow-sm`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground truncate">
                  {kpi.label}
                </p>
                <p className={`text-2xl font-extrabold tabular-nums leading-tight mt-1 ${kpi.num}`}>
                  {number(kpi.value)}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {kpi.sub}
                </p>
              </div>
              <div
                className={`size-10 rounded-xl shrink-0 flex items-center justify-center ${kpi.iconBox}`}
              >
                <Icon className="size-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Layout Ala SEG_1 / SIMBADA */}
      <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-4 items-start">
        <Card className="p-4 space-y-3.5 overflow-hidden">
          <div className="flex items-center gap-2 text-sm font-semibold border-b pb-2.5">
            <MapIcon className="size-4 text-primary" />
            Filter Pemetaan
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Cari Desa / Kelurahan
            </label>
            <div className="relative">
              <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ketik nama desa..."
                className="pl-8 h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-2">
            <div className="space-y-1.5 min-w-0">
              <label className="text-xs font-medium text-muted-foreground">
                Tahun
              </label>
              <Select value={tahun} onValueChange={setTahun}>
                <SelectTrigger className="w-full h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2025">2025</SelectItem>
                  <SelectItem value="2026">2026</SelectItem>
                  <SelectItem value="2027">2027</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 min-w-0">
              <label className="text-xs font-medium text-muted-foreground">
                Periode
              </label>
              <Select value={bulan} onValueChange={setBulan}>
                <SelectTrigger className="w-full h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_OPTIONS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label className="text-xs font-medium text-muted-foreground">
              Kategori Indikator
            </label>
            <Select
              value={kategori}
              onValueChange={(v) => {
                setKategori(v);
                setIndikatorId("");
              }}
            >
              <SelectTrigger className="w-full h-9 text-xs truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KATEGORI_OPTIONS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label className="text-xs font-medium text-muted-foreground">
              Indikator Kesehatan
            </label>
            <Select
              value={activeIndId}
              onValueChange={(v) => setIndikatorId(v)}
              disabled={filteredIndicators.length === 0}
            >
              <SelectTrigger className="w-full h-9 text-xs truncate">
                <SelectValue
                  placeholder={
                    mapDataQuery.isPending
                      ? "Memuat..."
                      : `Tidak ada indikator di tahun ${tahun}`
                  }
                />
              </SelectTrigger>
              <SelectContent className="max-w-[360px]">
                {filteredIndicators.map((ind: any) => (
                  <SelectItem key={ind.id} value={ind.id}>
                    {ind.namaIndikator}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!isOperator && (
            <div className="space-y-1.5 min-w-0">
              <label className="text-xs font-medium text-muted-foreground">
                Puskesmas
              </label>
              <Select value={faskesId} onValueChange={setFaskesId}>
                <SelectTrigger className="w-full h-9 text-xs truncate">
                  <SelectValue placeholder="Semua Puskesmas" />
                </SelectTrigger>
                <SelectContent className="max-w-[340px]">
                  <SelectItem value="ALL">
                    Semua Puskesmas ({puskesmasList.length})
                  </SelectItem>
                  {puskesmasList.map((f: any) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.namaFaskes}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Layers className="size-3.5" />
              Tampilan Peta
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["satellite", "Satelit"],
                  ["topo", "Topografi"],
                  ["osm", "Jalan"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={basemap === key ? "default" : "outline"}
                  className="h-8 text-[11px]"
                  onClick={() => setBasemap(key)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          {/* Detail Desa Terpilih */}
          {selected && (
            <div className="pt-3 border-t space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold flex items-center gap-1 text-foreground truncate">
                    <MapPin className="size-3.5 text-primary shrink-0" />
                    {selected.props?.namaDesa}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Kec. {selected.props?.namaKecamatan}
                    {selectedStat?.namaFaskes
                      ? ` • ${selectedStat.namaFaskes.replace(/^UPTD PUSKESMAS /i, "PKM ")}`
                      : ""}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={`text-[10px] shrink-0 ${
                    selectedStat?.status === "HIJAU"
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                      : selectedStat?.status === "KUNING"
                        ? "bg-amber-500/10 text-amber-700 border-amber-500/30"
                        : selectedStat?.status === "MERAH"
                          ? "bg-red-500/10 text-red-700 border-red-500/30"
                          : ""
                  }`}
                >
                  {selectedStat?.status === "HIJAU"
                    ? "Baik"
                    : selectedStat?.status === "KUNING"
                      ? "Sedang"
                      : selectedStat?.status === "MERAH"
                        ? "Kurang"
                        : "Belum Input"}
                </Badge>
              </div>
              <div className="rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {MONTH_OPTIONS.find((m) => m.value === bulan)?.label}
                </span>
                <strong className="text-sm font-bold text-primary tabular-nums">
                  {number(selectedStat?.realisasi || 0)}
                </strong>
              </div>
              {selectedStat?.bulanan && (
                <div className="grid grid-cols-4 gap-1 pt-0.5">
                  {SHORT_MONTHS.map((m, idx) => {
                    const isActiveMonth = Number(bulan) === idx + 1;
                    return (
                      <div
                        key={m}
                        className={`text-center rounded py-1 px-0.5 transition-colors ${
                          isActiveMonth ? "ring-1.5 ring-primary font-bold " : ""
                        }${
                          selectedStat.bulanan[idx]
                            ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                            : "bg-muted/40 text-muted-foreground"
                        }`}
                      >
                        <span className="block text-[9px]">{m}</span>
                        <span className="block text-[10px] font-semibold tabular-nums">
                          {number(selectedStat.bulanan[idx] || 0)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Kolom Kanan: Kanvas Peta + List Desa Ringkas */}
        <div className="space-y-4 min-w-0">
          <Card className="p-2 h-[580px] lg:h-[670px] flex flex-col relative overflow-hidden">
            <div className="px-2.5 py-2 flex items-center justify-between text-xs border-b mb-2">
              <span className="font-medium truncate">
                Indikator:{" "}
                <strong className="text-foreground">{activeIndName}</strong>
              </span>
              <span className="text-muted-foreground shrink-0 ml-2 tabular-nums">
                {geoQuery.isPending || mapDataQuery.isPending
                  ? "Memuat..."
                  : `${allowedKodes.size} desa • Realisasi ${number(summary.totalRealisasi)}`}
              </span>
            </div>
            <div className="flex-1 min-h-0 relative">
              {geoQuery.data ? (
                <PetaDesaCanvas
                  geojson={geoQuery.data}
                  statsByKode={statsByKode}
                  allowedKodes={allowedKodes}
                  selectedKode={selected?.props?.kodeDesa ?? null}
                  basemap={basemap}
                  searchQuery={search}
                  onSelectDesa={handleSelectDesa}
                  fitTrigger={fitTrigger}
                  puskesmasMarkers={pkmMarkerQuery.data ?? []}
                  selectedFaskesName={selectedFaskesName}
                />
              ) : geoQuery.error ? (
                <div className="w-full h-full flex items-center justify-center text-sm text-destructive">
                  Gagal memuat data batas desa.
                </div>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm text-muted-foreground gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  Memuat batas wilayah desa Konawe Selatan...
                </div>
              )}

              {/* Floating Legend inside map */}
              <div className="absolute bottom-3 left-3 z-[400] bg-white/95 dark:bg-slate-900/95 backdrop-blur rounded-lg border shadow-md px-3 py-2 text-[11px] space-y-1 pointer-events-none">
                <div className="font-bold text-[10px] uppercase tracking-wider text-muted-foreground">
                  Status Capaian Desa
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="flex items-center gap-1.5">
                    <i className="size-2.5 rounded-sm bg-[#16A34A] inline-block" />
                    Baik / Tinggi
                  </span>
                  <span className="flex items-center gap-1.5">
                    <i className="size-2.5 rounded-sm bg-[#F59E0B] inline-block" />
                    Sedang
                  </span>
                  <span className="flex items-center gap-1.5">
                    <i className="size-2.5 rounded-sm bg-[#DC2626] inline-block" />
                    Kurang (Prioritas)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <i className="size-2.5 rounded-sm bg-[#0284C7]/60 inline-block border border-white" />
                    Belum Input
                  </span>
                  <span className="flex items-center gap-1.5">
                    <i className="size-4 rounded-full bg-[#0B4EA2] text-white inline-flex items-center justify-center font-bold text-[10px] leading-none border border-white">+</i>
                    Lokasi Puskesmas
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {/* List Desa & Capaian (ringkas, muncul saat indikator dipilih) */}
          {activeIndId && effectiveStats.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 bg-muted/20">
                <div className="min-w-0 flex items-center gap-2">
                  <List className="size-4 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      Daftar Desa — {activeIndName}
                    </p>
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      Periode {activePeriodeLabel} • {filteredListStats.length}{" "}
                      dari {effectiveStats.length} desa
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      ["ALL", "Semua"],
                      ["MERAH", "Kurang"],
                      ["KUNING", "Sedang"],
                      ["HIJAU", "Baik"],
                      ["BELUM", "Belum"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setListStatus(key)}
                      className={`h-6 px-2 rounded-md text-[11px] font-medium border transition-colors ${
                        listStatus === key
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-muted-foreground border-border hover:bg-muted"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[11px] gap-1"
                    onClick={() =>
                      setListSort((s) =>
                        s === "asc" ? "desc" : s === "desc" ? "name" : "asc",
                      )
                    }
                    title="Ubah urutan daftar"
                  >
                    <ArrowUpDown className="size-3" />
                    {listSort === "asc"
                      ? "Terendah"
                      : listSort === "desc"
                        ? "Tertinggi"
                        : "A–Z"}
                  </Button>
                </div>
              </div>

              <div className="max-h-[280px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-background border-b z-10 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="text-left font-semibold py-1.5 px-3 w-9">
                        #
                      </th>
                      <th className="text-left font-semibold py-1.5 px-2">
                        Desa / Kelurahan
                      </th>
                      <th className="text-left font-semibold py-1.5 px-2 hidden sm:table-cell">
                        Puskesmas
                      </th>
                      <th className="text-right font-semibold py-1.5 px-2 w-24">
                        Capaian
                      </th>
                      <th className="text-center font-semibold py-1.5 px-3 w-24">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredListStats.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-6 text-center text-xs text-muted-foreground"
                        >
                          Tidak ada desa yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredListStats.map((d, idx) => {
                        const isSelected = selected?.props?.kodeDesa === d.kodeDesa;
                        return (
                          <tr
                            key={d.kodeDesa}
                            onClick={() =>
                              setSelected({
                                stat: d,
                                props: {
                                  kodeDesa: d.kodeDesa,
                                  namaDesa: d.namaDesa,
                                  namaKecamatan: d.namaKecamatan,
                                },
                              })
                            }
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? "bg-primary/10 hover:bg-primary/15"
                                : "hover:bg-muted/50"
                            }`}
                          >
                            <td className="py-1.5 px-3 text-muted-foreground tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-1.5 px-2">
                              <span className="font-medium text-foreground">
                                {d.namaDesa}
                              </span>
                              <span className="block text-[10px] text-muted-foreground">
                                Kec. {d.namaKecamatan}
                              </span>
                            </td>
                            <td className="py-1.5 px-2 text-muted-foreground hidden sm:table-cell truncate max-w-[180px]">
                              {d.namaFaskes
                                ? d.namaFaskes.replace(/^UPTD PUSKESMAS /i, "PKM ")
                                : "-"}
                            </td>
                            <td className="py-1.5 px-2 text-right font-bold tabular-nums text-foreground">
                              {number(d.realisasi)}
                            </td>
                            <td className="py-1.5 px-3 text-center">
                              <Badge
                                variant="outline"
                                className={`text-[10px] px-1.5 py-0 h-5 ${
                                  d.status === "HIJAU"
                                    ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                                    : d.status === "KUNING"
                                      ? "bg-amber-500/10 text-amber-700 border-amber-500/30"
                                      : d.status === "MERAH"
                                        ? "bg-red-500/10 text-red-700 border-red-500/30"
                                        : "text-muted-foreground"
                                }`}
                              >
                                {d.status === "HIJAU"
                                  ? "Baik"
                                  : d.status === "KUNING"
                                    ? "Sedang"
                                    : d.status === "MERAH"
                                      ? "Kurang"
                                      : "Belum"}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
