"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Map as MapIcon,
  ArrowRight,
  AlertTriangle,
  Loader2,
  MapPin,
  Inbox,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, number, queryString } from "@/lib/api";
import type {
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
      <div className="w-full h-full flex items-center justify-center bg-muted/40 rounded-lg text-xs text-muted-foreground gap-2">
        <Loader2 className="size-3.5 animate-spin" />
        Memuat peta...
      </div>
    ),
  },
);

interface DashboardPetaWidgetProps {
  tahun: string;
  faskesId?: string;
  faskesName?: string | null;
  isOperator?: boolean;
}

export function DashboardPetaWidget({
  tahun,
  faskesId,
  faskesName,
  isOperator,
}: DashboardPetaWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [indikatorId, setIndikatorId] = useState("");
  const [selectedKode, setSelectedKode] = useState<string | null>(null);

  // Lazy-load map assets only when this section is near the viewport
  useEffect(() => {
    const el = containerRef.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);

  const geoQuery = useQuery({
    queryKey: ["geojson-desa-konsel"],
    queryFn: async () => {
      const res = await fetch("/maps/desa-konsel.geojson");
      if (!res.ok) throw new Error("Gagal memuat batas desa.");
      return res.json();
    },
    enabled: inView,
    staleTime: Infinity,
  });

  const pkmMarkerQuery = useQuery<PuskesmasMarker[]>({
    queryKey: ["puskesmas-markers-konsel"],
    queryFn: async () => {
      const res = await fetch("/maps/puskesmas-konsel.json");
      if (!res.ok) return [];
      return res.json();
    },
    enabled: inView,
    staleTime: Infinity,
  });

  const mapDataQuery = useQuery({
    queryKey: ["dashboard-peta-desa", tahun, indikatorId, faskesId || "ALL"],
    queryFn: () =>
      api(
        `/reports/peta-desa?${queryString({
          tahun,
          bulan: "0",
          indikatorId: indikatorId || undefined,
          faskesId: !isOperator && faskesId ? faskesId : undefined,
        })}`,
      ),
    enabled: inView,
    staleTime: 2 * 60_000,
  });

  const availableIndikators: any[] = useMemo(() => {
    const raw = mapDataQuery.data?.availableIndikators;
    return Array.isArray(raw) ? raw : [];
  }, [mapDataQuery.data?.availableIndikators]);

  const activeIndId = useMemo(() => {
    if (
      indikatorId &&
      availableIndikators.some((i: any) => i.id === indikatorId)
    ) {
      return indikatorId;
    }
    const firstSpm = availableIndikators.find(
      (i: any) => String(i.kategoriIndikator || "").toUpperCase() === "SPM",
    );
    return firstSpm?.id || availableIndikators[0]?.id || "";
  }, [indikatorId, availableIndikators]);

  // Real DB data only (no simulation mode in executive dashboard)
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
    const filled = raw.filter((d) => d.realisasi > 0);
    if (filled.length === 0) return raw;
    const avg = filled.reduce((acc, d) => acc + d.realisasi, 0) / filled.length;
    return raw.map((d) => {
      if (d.realisasi <= 0) return { ...d, status: "BELUM" };
      if (d.target > 0) return d;
      const ratio = avg > 0 ? d.realisasi / avg : 1;
      return {
        ...d,
        status: ratio >= 0.9 ? "HIJAU" : ratio >= 0.5 ? "KUNING" : "MERAH",
      };
    });
  }, [mapDataQuery.data?.data, activeIndId]);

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
      filled = 0;
    for (const d of effectiveStats) {
      if (d.status === "HIJAU") hijau++;
      else if (d.status === "KUNING") kuning++;
      else if (d.status === "MERAH") merah++;
      else belum++;
      if (d.realisasi > 0) filled++;
    }
    return {
      total: effectiveStats.length,
      hijau,
      kuning,
      merah,
      belum,
      filled,
    };
  }, [effectiveStats]);

  const priorityDesa = useMemo(() => {
    const filled = effectiveStats.filter((d) => d.realisasi > 0);
    return [...filled]
      .sort(
        (a, b) =>
          a.realisasi - b.realisasi ||
          a.namaDesa.localeCompare(b.namaDesa, "id"),
      )
      .slice(0, 5);
  }, [effectiveStats]);

  const activeIndName =
    availableIndikators.find((i: any) => i.id === activeIndId)?.namaIndikator ||
    "Pilih indikator";

  return (
    <div ref={containerRef} className="mb-7">
      <Card className="overflow-hidden border shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b bg-muted/15">
          <div className="min-w-0">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span className="size-7 rounded-lg bg-primary/10 text-primary inline-flex items-center justify-center shrink-0">
                <MapIcon className="size-4" />
              </span>
              Sebaran Capaian Desa ({tahun})
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              {faskesName
                ? `Wilayah kerja ${faskesName} • Data riil akumulasi tahunan`
                : "Ringkasan spasial Kabupaten Konawe Selatan • Data riil akumulasi tahunan"}
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            {availableIndikators.length > 0 && (
              <Select value={activeIndId} onValueChange={setIndikatorId}>
                <SelectTrigger className="h-8 w-full sm:w-[230px] text-xs bg-background">
                  <SelectValue placeholder="Pilih indikator" />
                </SelectTrigger>
                <SelectContent className="max-w-[340px]">
                  {availableIndikators.map((ind: any) => (
                    <SelectItem key={ind.id} value={ind.id}>
                      {ind.namaIndikator}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5 shrink-0 border-primary/30 text-primary hover:bg-primary/5"
            >
              <Link href="/peta">
                Buka Peta Lengkap
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Kiri: Mini Peta */}
            <div className="lg:col-span-7 relative rounded-xl overflow-hidden border h-[290px] sm:h-[320px] bg-muted/20">
              {inView && geoQuery.data ? (
                <PetaDesaCanvas
                  geojson={geoQuery.data}
                  statsByKode={statsByKode}
                  allowedKodes={allowedKodes}
                  selectedKode={selectedKode}
                  basemap="satellite"
                  searchQuery=""
                  onSelectDesa={(_stat, props) =>
                    setSelectedKode(props?.kodeDesa ?? null)
                  }
                  fitTrigger={0}
                  puskesmasMarkers={pkmMarkerQuery.data ?? []}
                  selectedFaskesName={faskesName ?? null}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-muted-foreground gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  Menyiapkan peta wilayah...
                </div>
              )}

              {/* Legenda mini */}
              <div className="absolute bottom-2.5 left-2.5 z-[400] bg-white/92 dark:bg-slate-900/92 backdrop-blur rounded-md border shadow-sm px-2.5 py-1.5 text-[10px] flex items-center gap-2.5 flex-wrap pointer-events-none">
                <span className="flex items-center gap-1">
                  <i className="size-2 rounded-sm bg-[#16A34A]" /> Baik
                </span>
                <span className="flex items-center gap-1">
                  <i className="size-2 rounded-sm bg-[#F59E0B]" /> Sedang
                </span>
                <span className="flex items-center gap-1">
                  <i className="size-2 rounded-sm bg-[#DC2626]" /> Kurang
                </span>
                <span className="flex items-center gap-1">
                  <i className="size-2 rounded-sm bg-[#0284C7]/70" /> Belum
                </span>
              </div>
            </div>

            {/* Kanan: Ringkasan Status + 5 Desa Prioritas */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-3">
              <div className="grid grid-cols-4 gap-2">
                {[
                  {
                    label: "Baik",
                    value: summary.hijau,
                    cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
                  },
                  {
                    label: "Sedang",
                    value: summary.kuning,
                    cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
                  },
                  {
                    label: "Kurang",
                    value: summary.merah,
                    cls: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20",
                  },
                  {
                    label: "Belum",
                    value: summary.belum,
                    cls: "bg-muted/60 text-muted-foreground border-border",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-lg border px-2 py-2 text-center ${item.cls}`}
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-wide">
                      {item.label}
                    </p>
                    <p className="text-lg font-extrabold tabular-nums leading-tight mt-0.5">
                      {number(item.value)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex-1 rounded-xl border bg-background flex flex-col overflow-hidden">
                <div className="px-3 py-2 border-b bg-muted/20 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                    <AlertTriangle className="size-3.5 text-amber-600" />
                    5 Desa Prioritas
                  </span>
                  <span className="text-[10px] text-muted-foreground truncate max-w-[160px]">
                    {activeIndName}
                  </span>
                </div>

                {mapDataQuery.isPending ? (
                  <div className="flex-1 flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
                    <Loader2 className="size-3.5 animate-spin" />
                    Memuat data desa...
                  </div>
                ) : priorityDesa.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center px-4 py-6 text-center gap-1.5">
                    <Inbox className="size-6 text-muted-foreground/60" />
                    <p className="text-xs font-medium text-foreground">
                      Belum ada input capaian per desa
                    </p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Tahun {tahun} belum memiliki realisasi desa untuk indikator
                      ini. Input melalui menu Capaian Kinerja atau lihat pratinjau
                      di Peta Lengkap.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border/60 flex-1">
                    {priorityDesa.map((d, idx) => {
                      const isSel = selectedKode === d.kodeDesa;
                      return (
                        <button
                          key={d.kodeDesa}
                          type="button"
                          onClick={() => setSelectedKode(d.kodeDesa)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                            isSel ? "bg-primary/10" : "hover:bg-muted/50"
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-[10px] font-bold text-muted-foreground tabular-nums w-4">
                              {idx + 1}.
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-foreground truncate flex items-center gap-1">
                                <MapPin className="size-3 text-primary shrink-0" />
                                {d.namaDesa}
                              </p>
                              <p className="text-[10px] text-muted-foreground truncate">
                                Kec. {d.namaKecamatan}
                                {d.namaFaskes
                                  ? ` • ${d.namaFaskes.replace(/^UPTD PUSKESMAS /i, "PKM ")}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold tabular-nums text-foreground">
                              {number(d.realisasi)}
                            </span>
                            <Badge
                              variant="outline"
                              className={`text-[10px] px-1.5 py-0 h-5 ${
                                d.status === "HIJAU"
                                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                                  : d.status === "KUNING"
                                    ? "bg-amber-500/10 text-amber-700 border-amber-500/30"
                                    : "bg-red-500/10 text-red-700 border-red-500/30"
                              }`}
                            >
                              {d.status === "HIJAU"
                                ? "Baik"
                                : d.status === "KUNING"
                                  ? "Sedang"
                                  : "Kurang"}
                            </Badge>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
