"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, MapPin, Save, Search } from "lucide-react";
import { api, write, number } from "@/lib/api";

const MONTH_LABELS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const MONTH_KEYS = [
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

interface DesaCapaianDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  capaianId: string | null;
  initialBulan?: number;
  readOnly?: boolean;
}

export function DesaCapaianDialog({
  open,
  onOpenChange,
  capaianId,
  initialBulan,
  readOnly = false,
}: DesaCapaianDialogProps) {
  const qc = useQueryClient();
  const [bulan, setBulan] = useState<number>(
    () => initialBulan || new Date().getMonth() + 1,
  );
  const [search, setSearch] = useState("");
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open && initialBulan && initialBulan >= 1 && initialBulan <= 12) {
      setBulan(initialBulan);
    }
  }, [open, initialBulan, capaianId]);

  const q = useQuery({
    queryKey: ["capaian-desa", capaianId],
    queryFn: () => api(`/capaian/kinerja/${capaianId}/desa`),
    enabled: open && !!capaianId,
    staleTime: 30_000,
  });

  const monthKey = MONTH_KEYS[bulan - 1];

  useEffect(() => {
    if (!q.data?.items) return;
    const vals: Record<string, string> = {};
    for (const item of q.data.items) {
      vals[item.desaId] = String(item[monthKey] ?? 0);
    }
    setDraftValues(vals);
  }, [q.data, monthKey]);

  const filteredItems = useMemo(() => {
    const list: any[] = q.data?.items || [];
    const s = search.trim().toLowerCase();
    if (!s) return list;
    return list.filter(
      (i) =>
        i.namaDesa.toLowerCase().includes(s) ||
        i.kodeDesa.toLowerCase().includes(s),
    );
  }, [q.data?.items, search]);

  const totalBulan = useMemo(() => {
    const list: any[] = q.data?.items || [];
    return list.reduce(
      (acc, i) => acc + (Number(draftValues[i.desaId]) || 0),
      0,
    );
  }, [q.data?.items, draftValues]);

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!capaianId || !q.data?.items) return;
      const items = q.data.items.map((i: any) => ({
        desaId: i.desaId,
        nilai: Math.max(0, Number(draftValues[i.desaId]) || 0),
      }));
      return write(`/capaian/kinerja/${capaianId}/desa`, { bulan, items }, "PUT");
    },
    onSuccess: (res: any) => {
      toast.success(
        `Capaian ${MONTH_LABELS[bulan - 1]} tersimpan (Total akumulasi desa: ${number(res?.totalBulan ?? totalBulan)}).`,
      );
      qc.invalidateQueries({ queryKey: ["capaian-desa", capaianId] });
      qc.invalidateQueries({ queryKey: ["capaian"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["peta-desa"] });
      onOpenChange(false);
    },
    onError: (e: any) => {
      toast.error(e.message || "Gagal menyimpan capaian per desa.");
    },
  });

  const info = q.data?.capaian;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <MapPin className="h-5 w-5 text-primary" />
            Input Capaian per Desa — {MONTH_LABELS[bulan - 1]}
          </DialogTitle>
          <DialogDescription>
            {info ? (
              <>
                <span className="font-semibold text-foreground">
                  {info.indikator?.namaIndikator}
                </span>{" "}
                — {info.namaFaskes} (Kec. {info.namaKecamatan}, {info.tahun}).
                Nilai bulan {MONTH_LABELS[bulan - 1]} Puskesmas dihitung otomatis
                dari akumulasi seluruh desa.
              </>
            ) : (
              "Memuat data indikator dan daftar desa binaan..."
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 py-2 border-b shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Bulan:
            </span>
            <Select
              value={String(bulan)}
              onValueChange={(v) => setBulan(Number(v))}
            >
              <SelectTrigger className="w-[145px] h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_LABELS.map((label, idx) => (
                  <SelectItem key={idx} value={String(idx + 1)}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="relative flex-1 min-w-[180px]">
            <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama desa / kelurahan..."
              className="pl-8 h-9 text-xs"
            />
          </div>

          <Badge variant="outline" className="h-9 px-3 text-xs font-semibold">
            {filteredItems.length} Desa
          </Badge>
        </div>

        <div className="flex-1 overflow-y-auto min-h-[240px]">
          {q.isPending ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground text-sm gap-2">
              <Loader2 className="size-4 animate-spin" />
              Memuat daftar desa...
            </div>
          ) : q.error ? (
            <div className="text-center py-10 text-sm text-destructive">
              {(q.error as any)?.message || "Gagal memuat daftar desa."}
            </div>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-muted/95 backdrop-blur z-10 border-b text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="text-center py-2.5 px-2 w-10">No</th>
                  <th className="text-left py-2.5 px-2.5">Desa / Kelurahan</th>
                  <th className="text-right py-2.5 px-2.5 w-36">
                    Capaian {MONTH_LABELS[bulan - 1]}
                  </th>
                  <th className="text-right py-2.5 px-2.5 w-24">
                    Total {info?.tahun ?? ""}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item: any, idx: number) => {
                  const baseYearWithoutCurrent =
                    Number(item.totalTahunan || 0) -
                    Number(item[monthKey] || 0);
                  const liveAcc =
                    baseYearWithoutCurrent +
                    (Number(draftValues[item.desaId]) || 0);
                  return (
                    <tr
                      key={item.desaId}
                      className="border-b last:border-b-0 hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-2 px-2 text-center text-muted-foreground tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="font-semibold text-foreground leading-tight">
                          {item.namaDesa}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                          {item.kodeDesa}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          disabled={readOnly}
                          value={draftValues[item.desaId] ?? "0"}
                          onChange={(e) =>
                            setDraftValues((prev) => ({
                              ...prev,
                              [item.desaId]: e.target.value,
                            }))
                          }
                          className="h-8 text-right text-xs font-semibold tabular-nums border-primary/30 focus-visible:ring-primary"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-right tabular-nums font-medium text-muted-foreground">
                        {number(liveAcc)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t pt-3 flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="text-xs">
            Akumulasi Bulan {MONTH_LABELS[bulan - 1]}:{" "}
            <strong className="tabular-nums text-primary text-sm">
              {number(totalBulan)}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saveMut.isPending}
            >
              Tutup
            </Button>
            {!readOnly && (
              <Button
                onClick={() => saveMut.mutate()}
                disabled={
                  saveMut.isPending || q.isPending || !q.data?.items?.length
                }
                className="gap-1.5"
              >
                {saveMut.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                Simpan &amp; Hitung Akumulasi
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
