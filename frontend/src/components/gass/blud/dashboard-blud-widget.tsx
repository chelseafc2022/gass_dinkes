"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Landmark,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Scale,
  Wallet,
  Loader2,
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
import { api, percent, queryString, rupiah } from "@/lib/api";

interface DashboardBludWidgetProps {
  tahun: string;
  faskesId?: string;
  faskesName?: string | null;
  isOperator?: boolean;
}

function compactRp(v: number): string {
  return `Rp ${new Intl.NumberFormat("id-ID", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v)}`;
}

export function DashboardBludWidget({
  tahun,
  faskesId,
  faskesName,
  isOperator,
}: DashboardBludWidgetProps) {
  const q = useQuery({
    queryKey: ["dashboard-blud-summary", tahun, faskesId || "ALL"],
    queryFn: () =>
      api(
        `/blud?${queryString({
          tahun,
          faskesId: !isOperator && faskesId ? faskesId : undefined,
        })}`,
      ),
    staleTime: 2 * 60_000,
  });

  const s = q.data?.summary ?? {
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

  return (
    <Card className="overflow-hidden border shadow-sm">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b bg-primary/5 pb-3">
        <div className="min-w-0">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 flex-wrap">
            <span className="size-7 rounded-lg bg-primary/15 text-primary inline-flex items-center justify-center shrink-0">
              <Landmark className="size-4" />
            </span>
            Realisasi BLUD — Pendapatan &amp; Belanja ({tahun})
            <Badge
              variant="outline"
              className="text-[10px] font-medium bg-background border-primary/25 text-primary"
            >
              Modul terpisah dari serapan Sub Kegiatan
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            {faskesName
              ? `Arus pendapatan & belanja BLUD ${faskesName}`
              : "Ringkasan seluruh Puskesmas & BLUD RSU Konawe Selatan"}
          </CardDescription>
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1.5 shrink-0 border-primary/30 text-primary hover:bg-primary/10 bg-background"
        >
          <Link href="/blud">
            Lihat Detail BLUD
            <ArrowRight className="size-3.5" />
          </Link>
        </Button>
      </CardHeader>

      <CardContent className="p-4">
        {q.isPending ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Memuat ringkasan Realisasi BLUD...
          </div>
        ) : q.isError ? (
          <p className="py-4 text-xs text-destructive text-center">
            Gagal memuat ringkasan BLUD.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="rounded-xl border bg-card px-3.5 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Total Pendapatan
                </p>
                <p className="text-base font-extrabold tabular-nums text-primary mt-0.5 truncate">
                  {rupiah(s.totalPendapatan)}
                </p>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                  Target {compactRp(s.totalTargetPendapatan)} (
                  {percent(s.persenPendapatan)}%)
                </p>
              </div>
              <div className="size-9 rounded-lg bg-primary/10 text-primary shrink-0 flex items-center justify-center">
                <TrendingUp className="size-4" />
              </div>
            </div>

            <div className="rounded-xl border bg-card px-3.5 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Total Belanja
                </p>
                <p className="text-base font-extrabold tabular-nums text-sky-700 dark:text-sky-400 mt-0.5 truncate">
                  {rupiah(s.totalBelanja)}
                </p>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                  Pagu {compactRp(s.totalTargetBelanja)} (
                  {percent(s.persenBelanja)}%)
                </p>
              </div>
              <div className="size-9 rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-400 shrink-0 flex items-center justify-center">
                <TrendingDown className="size-4" />
              </div>
            </div>

            <div className="rounded-xl border bg-card px-3.5 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Rasio Belanja / Pendapatan
                </p>
                <p className="text-base font-extrabold tabular-nums text-foreground mt-0.5">
                  {percent(s.rasioBelanja)}%
                </p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {s.faskesSudahInput} dari {s.totalFaskes} faskes terisi
                </p>
              </div>
              <div className="size-9 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400 shrink-0 flex items-center justify-center">
                <Scale className="size-4" />
              </div>
            </div>

            <div className="rounded-xl border bg-card px-3.5 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Sisa Saldo BLUD
                </p>
                <p
                  className={`text-base font-extrabold tabular-nums mt-0.5 truncate ${
                    s.sisaSaldo < 0
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {rupiah(s.sisaSaldo)}
                </p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {s.sisaSaldo < 0 ? "Defisit" : "Surplus"} (Pendapatan − Belanja)
                </p>
              </div>
              <div
                className={`size-9 rounded-lg shrink-0 flex items-center justify-center ${
                  s.sisaSaldo < 0
                    ? "bg-red-500/12 text-red-600 dark:text-red-400"
                    : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                <Wallet className="size-4" />
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
