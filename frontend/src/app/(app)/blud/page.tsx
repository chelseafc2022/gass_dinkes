"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Landmark,
  TrendingUp,
  TrendingDown,
  Scale,
  Wallet,
  Search,
  Pencil,
  Eye,
  Loader2,
  Building2,
} from "lucide-react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/components/gass/providers";
import { api, percent, queryString, rupiah } from "@/lib/api";

const MONTH_KEYS = [
  { key: "jan", label: "Januari" },
  { key: "feb", label: "Februari" },
  { key: "mar", label: "Maret" },
  { key: "apr", label: "April" },
  { key: "mei", label: "Mei" },
  { key: "jun", label: "Juni" },
  { key: "jul", label: "Juli" },
  { key: "ags", label: "Agustus" },
  { key: "sep", label: "September" },
  { key: "okt", label: "Oktober" },
  { key: "nov", label: "November" },
  { key: "des", label: "Desember" },
] as const;

type MonthKey = (typeof MONTH_KEYS)[number]["key"];

interface BludSeries {
  jenis: "PENDAPATAN" | "BELANJA";
  target: number;
  jan: number;
  feb: number;
  mar: number;
  apr: number;
  mei: number;
  jun: number;
  jul: number;
  ags: number;
  sep: number;
  okt: number;
  nov: number;
  des: number;
  total: number;
  persen: number;
  catatan: string | null;
}

interface BludRow {
  faskesId: string;
  namaFaskes: string;
  jenisFaskes: string;
  namaKecamatan: string;
  pendapatan: BludSeries;
  belanja: BludSeries;
  sisaSaldo: number;
  rasioBelanja: number;
}

type DraftForm = {
  target: string;
  catatan: string;
} & Record<MonthKey, string>;

function toDraft(s: BludSeries): DraftForm {
  const out: any = {
    target: s.target ? String(s.target) : "",
    catatan: s.catatan || "",
  };
  for (const m of MONTH_KEYS) {
    out[m.key] = s[m.key] ? String(s[m.key]) : "";
  }
  return out;
}

function parseMoney(v: string): number {
  const clean = String(v || "").replace(/[^\d.]/g, "");
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function sumDraft(d: DraftForm): number {
  return MONTH_KEYS.reduce((acc, m) => acc + parseMoney(d[m.key]), 0);
}

function compactRp(v: number): string {
  return `Rp ${new Intl.NumberFormat("id-ID", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v)}`;
}

export default function BludPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isReadOnly = user?.role === "KEPALA_DINAS";
  const isOperator = user?.role === "OPERATOR_PUSKESMAS";

  const [tahun, setTahun] = useState("2026");
  const [jenisFaskes, setJenisFaskes] = useState("ALL");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<BludRow | null>(null);
  const [pendDraft, setPendDraft] = useState<DraftForm | null>(null);
  const [belDraft, setBelDraft] = useState<DraftForm | null>(null);

  const q = useQuery({
    queryKey: ["blud", tahun, jenisFaskes],
    queryFn: () =>
      api(
        `/blud?${queryString({
          tahun,
          jenisFaskes:
            !isOperator && jenisFaskes !== "ALL" ? jenisFaskes : undefined,
        })}`,
      ),
    staleTime: 60_000,
  });

  const rows: BludRow[] = useMemo(() => {
    const raw: BludRow[] = q.data?.data ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return raw;
    return raw.filter(
      (r) =>
        r.namaFaskes.toLowerCase().includes(term) ||
        r.namaKecamatan.toLowerCase().includes(term),
    );
  }, [q.data?.data, search]);

  const summary = q.data?.summary ?? {
    totalFaskes: 0,
    faskesSudahInput: 0,
    totalTargetPendapatan: 0,
    totalPendapatan: 0,
    persenPendapatan: 0,
    totalTargetBelanja: 0,
    totalBelanja: 0,
    persenBelanja: 0,
    rasioBelanja: 0,
    sisaSaldo: 0,
  };

  const monthly = q.data?.monthly ?? [];

  const openEditor = (row: BludRow) => {
    setEditing(row);
    setPendDraft(toDraft(row.pendapatan));
    setBelDraft(toDraft(row.belanja));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!editing || !pendDraft || !belDraft) return;
      const buildPayload = (
        jenis: "PENDAPATAN" | "BELANJA",
        draft: DraftForm,
      ) => {
        const payload: Record<string, any> = {
          faskesId: editing.faskesId,
          tahun: Number(tahun),
          jenis,
          target: parseMoney(draft.target),
          catatan: draft.catatan.trim() || null,
        };
        for (const m of MONTH_KEYS) {
          payload[m.key] = parseMoney(draft[m.key]);
        }
        return payload;
      };

      await Promise.all([
        api("/blud", {
          method: "PUT",
          body: JSON.stringify(buildPayload("PENDAPATAN", pendDraft)),
        }),
        api("/blud", {
          method: "PUT",
          body: JSON.stringify(buildPayload("BELANJA", belDraft)),
        }),
      ]);
    },
    onSuccess: () => {
      toast.success(`Realisasi BLUD ${editing?.namaFaskes} tersimpan.`);
      qc.invalidateQueries({ queryKey: ["blud"] });
      setEditing(null);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Gagal menyimpan data BLUD.");
    },
  });

  const livePendTotal = pendDraft ? sumDraft(pendDraft) : 0;
  const liveBelTotal = belDraft ? sumDraft(belDraft) : 0;
  const liveSaldo = livePendTotal - liveBelTotal;
  const liveRasio =
    livePendTotal > 0 ? (liveBelTotal / livePendTotal) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
            Keuangan BLUD
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Realisasi Pendapatan &amp; Belanja BLUD
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Pantau total pendapatan dan belanja yang bersumber dari pendapatan
            BLUD pada Puskesmas dan RSUD tahun {tahun}.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Select value={tahun} onValueChange={setTahun}>
            <SelectTrigger className="w-[100px] h-9 text-xs bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="2025">2025</SelectItem>
              <SelectItem value="2026">2026</SelectItem>
              <SelectItem value="2027">2027</SelectItem>
            </SelectContent>
          </Select>
          {!isOperator && (
            <Select value={jenisFaskes} onValueChange={setJenisFaskes}>
              <SelectTrigger className="w-[155px] h-9 text-xs bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Faskes BLUD</SelectItem>
                <SelectItem value="PUSKESMAS">Puskesmas</SelectItem>
                <SelectItem value="RUMAH_SAKIT">Rumah Sakit</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-xl border bg-card px-4 py-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Total Pendapatan
            </p>
            <p className="text-xl font-extrabold tabular-nums text-primary mt-1 truncate">
              {rupiah(summary.totalPendapatan)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
              Target {compactRp(summary.totalTargetPendapatan)} (
              {percent(summary.persenPendapatan)}%)
            </p>
          </div>
          <div className="size-10 rounded-xl bg-primary/10 text-primary shrink-0 flex items-center justify-center">
            <TrendingUp className="size-5" />
          </div>
        </div>

        <div className="rounded-xl border bg-card px-4 py-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Total Belanja
            </p>
            <p className="text-xl font-extrabold tabular-nums text-sky-700 dark:text-sky-400 mt-1 truncate">
              {rupiah(summary.totalBelanja)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
              Pagu {compactRp(summary.totalTargetBelanja)} (
              {percent(summary.persenBelanja)}%)
            </p>
          </div>
          <div className="size-10 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 shrink-0 flex items-center justify-center">
            <TrendingDown className="size-5" />
          </div>
        </div>

        <div className="rounded-xl border bg-card px-4 py-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Rasio Belanja / Pendapatan
            </p>
            <p className="text-xl font-extrabold tabular-nums text-foreground mt-1">
              {percent(summary.rasioBelanja)}%
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {summary.faskesSudahInput} dari {summary.totalFaskes} faskes
              terisi
            </p>
          </div>
          <div className="size-10 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 shrink-0 flex items-center justify-center">
            <Scale className="size-5" />
          </div>
        </div>

        <div className="rounded-xl border bg-card px-4 py-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Sisa Saldo BLUD
            </p>
            <p
              className={`text-xl font-extrabold tabular-nums mt-1 truncate ${
                summary.sisaSaldo < 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {rupiah(summary.sisaSaldo)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {summary.sisaSaldo < 0
                ? "Belanja melebihi pendapatan"
                : "Pendapatan − Belanja (surplus)"}
            </p>
          </div>
          <div
            className={`size-10 rounded-xl shrink-0 flex items-center justify-center ${
              summary.sisaSaldo < 0
                ? "bg-red-500/12 text-red-600 dark:text-red-400"
                : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
            }`}
          >
            <Wallet className="size-5" />
          </div>
        </div>
      </div>

      {/* Grafik Bulanan */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Landmark className="size-4 text-primary" />
              Perbandingan Bulanan Pendapatan vs Belanja ({tahun})
            </h2>
            <p className="text-xs text-muted-foreground">
              Akumulasi seluruh fasilitas kesehatan BLUD yang ditampilkan.
            </p>
          </div>
        </div>
        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={monthly}
              margin={{ top: 8, right: 12, left: 8, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis
                tickFormatter={(v) => compactRp(Number(v || 0))}
                tick={{ fontSize: 10 }}
                width={76}
              />
              <Tooltip
                formatter={(value: any) => rupiah(Number(value || 0))}
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey="pendapatan"
                name="Pendapatan"
                fill="#0B4EA2"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="belanja"
                name="Belanja"
                fill="#16A34A"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Tabel Rekap Faskes */}
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3 bg-muted/15">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Daftar Fasilitas Kesehatan BLUD
            </h2>
            <p className="text-xs text-muted-foreground">
              {rows.length} fasilitas • Klik{" "}
              <strong>{isReadOnly ? "Rincian" : "Input / Edit"}</strong> untuk
              mengelola realisasi bulanan (Jan–Des).
            </p>
          </div>
          {!isOperator && (
            <div className="relative w-full sm:w-[250px]">
              <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari puskesmas / RSUD..."
                className="pl-8 h-9 text-xs bg-background"
              />
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/30 border-b text-[11px] text-muted-foreground">
              <tr>
                <th className="text-left font-semibold py-2.5 px-4">
                  Fasilitas Kesehatan
                </th>
                <th className="text-right font-semibold py-2.5 px-3">
                  Realisasi Pendapatan
                </th>
                <th className="text-right font-semibold py-2.5 px-3">
                  Realisasi Belanja
                </th>
                <th className="text-right font-semibold py-2.5 px-3">
                  Rasio
                </th>
                <th className="text-right font-semibold py-2.5 px-3">
                  Sisa Saldo
                </th>
                <th className="text-center font-semibold py-2.5 px-4 w-28">
                  Tindakan
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {q.isPending ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-muted-foreground"
                  >
                    <Loader2 className="size-4 animate-spin inline mr-2" />
                    Memuat data Realisasi BLUD...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-muted-foreground"
                  >
                    Tidak ada fasilitas kesehatan BLUD ditemukan.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.faskesId}
                    className="hover:bg-muted/40 transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="size-7 rounded-lg bg-primary/10 text-primary shrink-0 flex items-center justify-center">
                          <Building2 className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">
                            {r.namaFaskes}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <Badge
                              variant="outline"
                              className={`text-[9px] px-1.5 py-0 h-4 ${
                                r.jenisFaskes === "RUMAH_SAKIT"
                                  ? "bg-sky-500/10 text-sky-700 border-sky-500/30"
                                  : "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                              }`}
                            >
                              {r.jenisFaskes === "RUMAH_SAKIT"
                                ? "RSUD"
                                : "Puskesmas"}
                            </Badge>
                            {r.namaKecamatan && (
                              <span className="text-[10px] text-muted-foreground">
                                Kec. {r.namaKecamatan}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <p className="font-bold text-primary">
                        {rupiah(r.pendapatan.total)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Target: {compactRp(r.pendapatan.target)} (
                        {percent(r.pendapatan.persen)}%)
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <p className="font-bold text-foreground">
                        {rupiah(r.belanja.total)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Pagu: {compactRp(r.belanja.target)} (
                        {percent(r.belanja.persen)}%)
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          r.pendapatan.total === 0
                            ? "text-muted-foreground"
                            : r.rasioBelanja > 100
                              ? "bg-red-500/10 text-red-700 border-red-500/30"
                              : "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                        }`}
                      >
                        {percent(r.rasioBelanja)}%
                      </Badge>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold tabular-nums ${
                        r.sisaSaldo < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {rupiah(r.sisaSaldo)}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] gap-1"
                        onClick={() => openEditor(r)}
                      >
                        {isReadOnly ? (
                          <>
                            <Eye className="size-3" />
                            Rincian
                          </>
                        ) : (
                          <>
                            <Pencil className="size-3" />
                            Input
                          </>
                        )}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Dialog Input / Rincian Pendapatan & Belanja */}
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">
              Realisasi BLUD {tahun} — {editing?.namaFaskes}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Isi nominal rupiah tanpa titik/koma. Sistem otomatis menghitung
              total, rasio belanja terhadap pendapatan, dan sisa saldo.
            </DialogDescription>
          </DialogHeader>

          {pendDraft && belDraft && (
            <div className="space-y-4">
              {/* Ringkasan Live */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-lg border bg-primary/5 px-3 py-2">
                  <p className="text-[10px] text-muted-foreground font-medium">
                    Total Pendapatan
                  </p>
                  <p className="text-xs font-bold text-primary tabular-nums mt-0.5">
                    {rupiah(livePendTotal)}
                  </p>
                </div>
                <div className="rounded-lg border bg-sky-500/5 px-3 py-2">
                  <p className="text-[10px] text-muted-foreground font-medium">
                    Total Belanja
                  </p>
                  <p className="text-xs font-bold text-sky-700 dark:text-sky-400 tabular-nums mt-0.5">
                    {rupiah(liveBelTotal)}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 px-3 py-2">
                  <p className="text-[10px] text-muted-foreground font-medium">
                    Rasio Belanja
                  </p>
                  <p className="text-xs font-bold text-foreground tabular-nums mt-0.5">
                    {percent(liveRasio)}%
                  </p>
                </div>
                <div
                  className={`rounded-lg border px-3 py-2 ${
                    liveSaldo < 0
                      ? "bg-red-500/10 border-red-500/30"
                      : "bg-emerald-500/10 border-emerald-500/30"
                  }`}
                >
                  <p className="text-[10px] text-muted-foreground font-medium">
                    Sisa Saldo
                  </p>
                  <p
                    className={`text-xs font-bold tabular-nums mt-0.5 ${
                      liveSaldo < 0
                        ? "text-red-700 dark:text-red-400"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    {rupiah(liveSaldo)}
                  </p>
                </div>
              </div>

              {/* Target Tahunan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">
                    Target Pendapatan RBA {tahun} (Rp)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    disabled={isReadOnly}
                    placeholder="0"
                    value={pendDraft.target}
                    onChange={(e) =>
                      setPendDraft({ ...pendDraft, target: e.target.value })
                    }
                    className="h-9 text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">
                    Pagu Belanja RBA {tahun} (Rp)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    disabled={isReadOnly}
                    placeholder="0"
                    value={belDraft.target}
                    onChange={(e) =>
                      setBelDraft({ ...belDraft, target: e.target.value })
                    }
                    className="h-9 text-xs tabular-nums"
                  />
                </div>
              </div>

              {/* Grid 12 Bulan Pendapatan vs Belanja */}
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 border-b text-[11px] text-muted-foreground">
                    <tr>
                      <th className="text-left font-semibold py-2 px-3 w-28">
                        Bulan
                      </th>
                      <th className="text-left font-semibold py-2 px-2">
                        Pendapatan (Rp)
                      </th>
                      <th className="text-left font-semibold py-2 px-2">
                        Belanja (Rp)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {MONTH_KEYS.map((m) => (
                      <tr key={m.key}>
                        <td className="py-1.5 px-3 font-medium text-foreground">
                          {m.label}
                        </td>
                        <td className="py-1 px-2">
                          <Input
                            type="number"
                            min={0}
                            disabled={isReadOnly}
                            placeholder="0"
                            value={pendDraft[m.key]}
                            onChange={(e) =>
                              setPendDraft({
                                ...pendDraft,
                                [m.key]: e.target.value,
                              })
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-1 px-2">
                          <Input
                            type="number"
                            min={0}
                            disabled={isReadOnly}
                            placeholder="0"
                            value={belDraft[m.key]}
                            onChange={(e) =>
                              setBelDraft({
                                ...belDraft,
                                [m.key]: e.target.value,
                              })
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
            >
              {isReadOnly ? "Tutup" : "Batal"}
            </Button>
            {!isReadOnly && (
              <Button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending && (
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                )}
                Simpan Realisasi BLUD
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
