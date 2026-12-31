import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Landmark, ArrowRight, SlidersHorizontal } from "lucide-react-native";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api, errorText } from "../../core/api";
import { allowed, currentPeriod, months, type BludResponse } from "../../core/domain";
import { useSession } from "../../core/session";
import { colors } from "../../core/theme";
import { Button, EmptyState, Loading, Message, Select } from "../../components/ui";
import { useOptions } from "../reports/hooks";

type Status = "HIJAU" | "KUNING" | "MERAH";
type Indicator = {
  id: string;
  nama: string;
  kategori: string;
  satuan?: string;
  target: number;
  realisasi: number;
  persentase: number;
  status: Status;
  tercapai: number;
  totalFaskes: number;
  ranking: {
    faskesId: string;
    namaFaskes: string;
    target: number;
    realisasi: number;
    persentase: number;
    status?: Status;
    reported: boolean;
  }[];
  trend: { triwulan: string; value: number }[];
};
type DashboardData = {
  threshold?: { hijauMin: number; kuningMin: number | null };
  summary: {
    faskes: number;
    indikator: number;
    capaian: number;
    serapan: number;
    targetKeuangan: number;
    realisasiKeuangan: number;
    tervalidasi: number;
    jumlahLaporan: number;
  };
  indicators: Indicator[];
};

/* ---------- Status & format helpers (one source of truth) ---------- */

const STATUS: Record<Status, { label: string; short: string; color: string; bg: string }> = {
  MERAH: { label: "Perlu perhatian", short: "Perhatian", color: colors.danger, bg: "#FEECEB" },
  KUNING: { label: "Perlu ditingkatkan", short: "Ditingkatkan", color: "#B45309", bg: "#FEF3C7" },
  HIJAU: { label: "Tercapai", short: "Tercapai", color: "#047857", bg: colors.mint },
};
const ORDER: Status[] = ["MERAH", "KUNING", "HIJAU"];

const statusOf = (p: number, t: { hijauMin: number; kuningMin: number | null }): Status =>
  p >= t.hijauMin ? "HIJAU" : t.kuningMin !== null && p >= t.kuningMin ? "KUNING" : "MERAH";

const pct = (n: number) =>
  `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(n)}%`;
const num = (n: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(n);
const rupiah = (n: number) => {
  const abs = Math.abs(n);
  const f = (v: number, s: string) =>
    `Rp${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(v)} ${s}`;
  if (abs >= 1e12) return f(n / 1e12, "T");
  if (abs >= 1e9) return f(n / 1e9, "M");
  if (abs >= 1e6) return f(n / 1e6, "jt");
  return `Rp${num(n)}`;
};

/* ---------- Small visual primitives ---------- */

function Pill({ status, compact }: { status: Status; compact?: boolean }) {
  const s = STATUS[status];
  return (
    <View style={[st.pill, { backgroundColor: s.bg }]}>
      <View style={[st.dot, { backgroundColor: s.color }]} />
      <Text style={[st.pillText, { color: s.color }]}>{compact ? s.short : s.label}</Text>
    </View>
  );
}

/** Bullet bar: value fill + target marker (standard statistical "bullet chart"). */
function Bullet({ value, target, color, height = 8, dark }: { value: number; target?: number; color: string; height?: number; dark?: boolean }) {
  return (
    <View style={{ height: height + 6, justifyContent: "center" }}>
      <View style={[st.track, { height, backgroundColor: dark ? "rgba(255,255,255,0.18)" : "#E8EEEC" }]}>
        <View style={{ height, width: `${Math.max(1.5, Math.min(100, value))}%`, backgroundColor: color, borderRadius: height }} />
      </View>
      {target !== undefined && target > 0 && target <= 100 && (
        <View style={[st.marker, { left: `${target}%`, height: height + 6, backgroundColor: dark ? colors.white : colors.text }]} />
      )}
    </View>
  );
}

/* ---------- Indicator row ---------- */

function IndicatorRow({ item, expanded, onToggle, threshold, multiFaskes }: {
  item: Indicator;
  expanded: boolean;
  onToggle: () => void;
  threshold: { hijauMin: number; kuningMin: number | null };
  multiFaskes: boolean;
}) {
  const s = STATUS[item.status];
  const lowest = item.ranking.slice(0, 5);
  return (
    <View style={st.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${item.nama}, capaian ${pct(item.persentase)}, ${s.label}`}
        onPress={onToggle}
        style={({ pressed }) => [{ gap: 8 }, pressed && { opacity: 0.6 }]}
      >
        <View style={st.rowTop}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.eyebrow}>{item.kategori.replaceAll("_", " ")}</Text>
            <Text style={st.rowTitle} numberOfLines={expanded ? undefined : 2}>{item.nama}</Text>
          </View>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            <Text style={[st.rowPct, { color: s.color }]}>{pct(item.persentase)}</Text>
            <Pill status={item.status} compact />
          </View>
        </View>
        <Bullet value={item.persentase} target={threshold.hijauMin} color={s.color} />
        <View style={st.rowTop}>
          <Text style={st.meta}>
            {num(item.realisasi)} dari {num(item.target)} {item.satuan ?? ""}
            {multiFaskes ? `  ·  ${item.tercapai}/${item.totalFaskes} faskes tercapai` : ""}
          </Text>
          {expanded ? <ChevronUp size={16} color={colors.muted} /> : <ChevronDown size={16} color={colors.muted} />}
        </View>
      </Pressable>

      {expanded && (
        <View style={st.detail}>
          <Text style={st.detailTitle}>Tren capaian kumulatif</Text>
          <View style={st.trend}>
            {item.trend.map((t) => {
              const c = STATUS[statusOf(t.value, threshold)].color;
              return (
                <View key={t.triwulan} style={st.trendCol}>
                  <Text style={st.trendVal}>{pct(t.value)}</Text>
                  <View style={st.trendBarBox}>
                    <View style={{ width: "100%", height: `${Math.max(3, Math.min(100, t.value))}%`, backgroundColor: c, borderRadius: 4 }} />
                  </View>
                  <Text style={st.trendLabel}>{t.triwulan}</Text>
                </View>
              );
            })}
          </View>
          {multiFaskes && lowest.length > 0 && (
            <>
              <Text style={st.detailTitle}>Faskes dengan capaian terendah</Text>
              {lowest.map((r, idx) => {
                const rs = r.reported ? (r.status ?? statusOf(r.persentase, threshold)) : "MERAH";
                return (
                  <View key={r.faskesId ?? idx} style={st.rankRow}>
                    <Text style={st.rankNo}>{idx + 1}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={st.rankName} numberOfLines={1}>{r.namaFaskes}</Text>
                      <Text style={st.meta}>
                        {r.reported ? `${num(r.realisasi)} dari ${num(r.target)}` : "Belum melaporkan"}
                      </Text>
                    </View>
                    <Text style={[st.rankPct, { color: STATUS[rs].color }]}>{r.reported ? pct(r.persentase) : "—"}</Text>
                  </View>
                );
              })}
            </>
          )}
        </View>
      )}
    </View>
  );
}

/* ---------- Screen ---------- */

export default function DashboardView({ executive = false }: { executive?: boolean }) {
  const { user } = useSession();
  const now = currentPeriod();
  const [year, setYear] = useState(now.year);
  const [month, setMonth] = useState(now.month);
  const [quarter, setQuarter] = useState("");
  const [facility, setFacility] = useState("");
  const [category, setCategory] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filter, setFilter] = useState<Status | "ALL">("ALL");
  const [expanded, setExpanded] = useState<string | null>(null);
  const options = useOptions();

  const query = useQuery({
    queryKey: ["dashboard", user?.id, year, quarter ? `q${quarter}` : month, facility, category],
    queryFn: ({ signal }) =>
      api<DashboardData>(
        `/dashboard?tahun=${year}&${quarter ? `triwulan=${quarter}` : `bulan=${month}`}${facility ? `&faskesId=${encodeURIComponent(facility)}` : ""}${category ? `&kategori=${category}` : ""}`,
        { signal },
      ),
    enabled: !!user,
  });

  const canSeeBlud = !!user && (allowed(user, "capaian_keuangan") || user.role === "KEPALA_DINAS");
  const bludQuery = useQuery({
    queryKey: ["dashboard-blud", user?.id, year, facility],
    queryFn: ({ signal }) =>
      api<BludResponse>(
        `/blud?tahun=${year}${user?.role !== "OPERATOR_PUSKESMAS" && facility ? `&faskesId=${encodeURIComponent(facility)}` : ""}`,
        { signal },
      ),
    enabled: canSeeBlud,
    staleTime: 2 * 60_000,
  });

  const data = query.data;
  const threshold = useMemo(() => data?.threshold ?? { hijauMin: 80, kuningMin: 50 }, [data]);
  const summary = data?.summary;
  const multiFaskes = (summary?.faskes ?? 0) > 1 && user?.role !== "OPERATOR_PUSKESMAS";

  const sorted = useMemo(
    () => [...(data?.indicators ?? [])].sort((a, b) => a.persentase - b.persentase),
    [data],
  );
  const counts = useMemo(() => {
    const c = { HIJAU: 0, KUNING: 0, MERAH: 0 } as Record<Status, number>;
    sorted.forEach((i) => (c[i.status] = (c[i.status] ?? 0) + 1));
    return c;
  }, [sorted]);
  const list = filter === "ALL" ? sorted : sorted.filter((i) => i.status === filter);

  const weakFacilities = useMemo(() => {
    const acc = new Map<string, { name: string; sum: number; n: number; red: number }>();
    sorted.forEach((i) =>
      i.ranking.forEach((r) => {
        if (!r.reported) return;
        const a = acc.get(r.faskesId) ?? { name: r.namaFaskes, sum: 0, n: 0, red: 0 };
        a.sum += r.persentase;
        a.n += 1;
        if ((r.status ?? statusOf(r.persentase, threshold)) === "MERAH") a.red += 1;
        acc.set(r.faskesId, a);
      }),
    );
    return [...acc.values()]
      .map((a) => ({ ...a, value: a.n ? a.sum / a.n : 0 }))
      .sort((a, b) => a.value - b.value)
      .slice(0, 5);
  }, [sorted, threshold]);

  if (!user) return null;

  const periodLabel = quarter ? `Triwulan ${quarter} ${year}` : `s.d. ${months[month - 1]} ${year}`;
  const scopeLabel = facility
    ? options.data?.faskes?.find((f) => f.id === facility)?.namaFaskes ?? "Faskes terpilih"
    : user.faskes?.namaFaskes ?? "Semua faskes";
  const overall = summary ? statusOf(summary.capaian, threshold) : "MERAH";
  const total = sorted.length;
  const verifPct = summary?.jumlahLaporan ? (summary.tervalidasi / summary.jumlahLaporan) * 100 : 0;

  const header = (
    <View style={{ gap: 14, paddingBottom: 6 }}>
      {/* 1. Judul + periode */}
      <View style={st.headRow}>
        <View style={{ flex: 1 }}>
          <Text style={st.caption}>Selamat datang, {user.name.split(" ")[0]}</Text>
          <Text accessibilityRole="header" style={st.title}>Ringkasan Kinerja</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ubah periode dan filter"
          accessibilityState={{ expanded: showFilters }}
          onPress={() => setShowFilters(!showFilters)}
          style={({ pressed }) => [st.periodChip, pressed && { opacity: 0.7 }]}
        >
          <SlidersHorizontal size={14} color={colors.primary} />
          <Text style={st.periodText}>{quarter ? `TW ${quarter}` : months[month - 1].slice(0, 3)} {year}</Text>
        </Pressable>
      </View>

      {showFilters && (
        <View style={st.card}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Select compact label="Tahun" value={String(year)} onChange={(v) => setYear(Number(v))}
                items={Array.from({ length: 6 }, (_, i) => ({ label: String(now.year + 1 - i), value: String(now.year + 1 - i) }))} />
            </View>
            <View style={{ flex: 1 }}>
              <Select compact label="Triwulan" value={quarter} onChange={setQuarter}
                items={[{ label: "Per bulan", value: "" }, ...[1, 2, 3, 4].map((n) => ({ label: `Triwulan ${n}`, value: String(n) }))]} />
            </View>
          </View>
          <View style={{ opacity: quarter ? 0.4 : 1 }} pointerEvents={quarter ? "none" : "auto"}>
            <Select compact label="Sampai bulan" value={String(month)} onChange={(v) => setMonth(Number(v))}
              items={months.map((label, i) => ({ label, value: String(i + 1) }))} />
          </View>
          {!executive && user.role !== "OPERATOR_PUSKESMAS" && (
            <Select compact label="Faskes" value={facility} onChange={setFacility}
              items={[{ label: "Semua faskes", value: "" }, ...(options.data?.faskes ?? []).map((f) => ({ label: f.namaFaskes, value: f.id }))]} />
          )}
          {!executive && (
            <Select compact label="Kategori indikator" value={category} onChange={setCategory}
              items={[{ label: "Semua kategori", value: "" }, ...["SPM", "IKU", "IKK", "INDIKATOR_PROGRAM"].map((k) => ({ label: k.replaceAll("_", " "), value: k }))]} />
          )}
        </View>
      )}

      {query.isError && (
        <>
          <Message error text={errorText(query.error)} />
          <Button secondary title="Coba lagi" onPress={() => void query.refetch()} />
        </>
      )}

      {summary && (
        <>
          {/* 2. Angka utama (headline) */}
          <View style={st.hero}>
            <View style={st.rowTop}>
              <Text style={st.heroLabel}>CAPAIAN KINERJA</Text>
              <View style={[st.pill, { backgroundColor: "rgba(255,255,255,0.14)" }]}>
                <View style={[st.dot, { backgroundColor: overall === "HIJAU" ? "#6EE7B7" : overall === "KUNING" ? "#FCD34D" : "#FCA5A5" }]} />
                <Text style={[st.pillText, { color: colors.white }]}>{STATUS[overall].label}</Text>
              </View>
            </View>
            <Text style={st.heroValue} accessibilityLabel={`Capaian kinerja ${pct(summary.capaian)}`}>{pct(summary.capaian)}</Text>
            <Bullet value={summary.capaian} target={threshold.hijauMin} color="#6EE7B7" height={10} dark />
            <View style={st.rowTop}>
              <Text style={st.heroSub}>0%</Text>
              <Text style={st.heroSub}>Target tercapai ≥ {pct(threshold.hijauMin)}</Text>
            </View>
            <Text style={st.heroNote}>
              Rata-rata {total} indikator{multiFaskes ? ` di ${summary.faskes} faskes` : ""} · {periodLabel}
              {"\n"}{scopeLabel}{category ? ` · ${category.replaceAll("_", " ")}` : ""}
            </Text>
          </View>

          {/* 3. Sebaran status indikator */}
          <View style={st.card}>
            <View style={st.rowTop}>
              <Text accessibilityRole="header" style={st.section}>Status {total} indikator</Text>
            </View>
            {total > 0 && (
              <View style={st.stack}>
                {ORDER.filter((k) => counts[k] > 0).map((k) => (
                  <View key={k} style={{ flex: counts[k], backgroundColor: STATUS[k].color }} />
                ))}
              </View>
            )}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {ORDER.map((k) => (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={`${counts[k]} indikator ${STATUS[k].label}, tampilkan`}
                  onPress={() => setFilter(filter === k ? "ALL" : k)}
                  style={({ pressed }) => [st.legend, filter === k && { borderColor: STATUS[k].color, backgroundColor: STATUS[k].bg }, pressed && { opacity: 0.7 }]}
                >
                  <Text style={[st.legendNum, { color: STATUS[k].color }]}>{counts[k]}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <View style={[st.dot, { backgroundColor: STATUS[k].color }]} />
                    <Text style={st.legendText} numberOfLines={1}>{STATUS[k].short}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>

          {/* 4. Indikator pendukung */}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={[st.card, st.kpi]}>
              <Text style={st.kpiLabel}>Serapan anggaran</Text>
              <Text style={st.kpiValue}>{pct(summary.serapan)}</Text>
              <Bullet value={summary.serapan} color={colors.teal} height={6} />
              <Text style={st.meta} numberOfLines={2}>{rupiah(summary.realisasiKeuangan)} dari {rupiah(summary.targetKeuangan)}</Text>
            </View>
            <View style={[st.card, st.kpi]}>
              <Text style={st.kpiLabel}>Laporan terverifikasi</Text>
              <Text style={st.kpiValue}>{pct(verifPct)}</Text>
              <Bullet value={verifPct} color={colors.teal} height={6} />
              <Text style={st.meta} numberOfLines={2}>{num(summary.tervalidasi)} dari {num(summary.jumlahLaporan)} laporan</Text>
            </View>
          </View>

          {/* 5. Ringkasan Realisasi BLUD (Pendapatan vs Belanja) */}
          {canSeeBlud && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/blud" as never)}
              style={({ pressed }) => [st.card, pressed && { opacity: 0.75 }]}
            >
              <View style={st.rowTop}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                  <Landmark size={16} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.section}>Realisasi BLUD ({year})</Text>
                    <Text style={st.caption}>Pendapatan & belanja terpisah dari Sub Kegiatan</Text>
                  </View>
                </View>
                <ArrowRight size={16} color={colors.primary} />
              </View>
              {bludQuery.data?.summary ? (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={st.meta}>Pendapatan</Text>
                    <Text style={{ fontSize: 13.5, fontWeight: "800", color: colors.primary, fontVariant: ["tabular-nums"] }}>
                      {rupiah(bludQuery.data.summary.totalPendapatan)}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.meta}>Belanja</Text>
                    <Text style={{ fontSize: 13.5, fontWeight: "800", color: "#0284C7", fontVariant: ["tabular-nums"] }}>
                      {rupiah(bludQuery.data.summary.totalBelanja)}
                    </Text>
                  </View>
                  <View style={{ flex: 1, alignItems: "flex-end" }}>
                    <Text style={st.meta}>Sisa Saldo</Text>
                    <Text
                      style={{
                        fontSize: 13.5,
                        fontWeight: "800",
                        color: bludQuery.data.summary.sisaSaldo < 0 ? colors.danger : "#15803D",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {rupiah(bludQuery.data.summary.sisaSaldo)}
                    </Text>
                  </View>
                </View>
              ) : (
                <Text style={st.meta}>Ketuk untuk membuka rincian Pendapatan & Belanja BLUD.</Text>
              )}
            </Pressable>
          )}

          {/* 6. Faskes perlu pembinaan (pimpinan / dinas) */}
          {multiFaskes && weakFacilities.length > 0 && (
            <View style={st.card}>
              <Text accessibilityRole="header" style={st.section}>Faskes perlu pembinaan</Text>
              <Text style={st.caption}>Rata-rata capaian terendah dari indikator yang dilaporkan</Text>
              {weakFacilities.map((f, idx) => {
                const fs = statusOf(f.value, threshold);
                return (
                  <View key={f.name} style={[st.rankRow, idx > 0 && st.divider]}>
                    <Text style={st.rankNo}>{idx + 1}</Text>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={st.rankName} numberOfLines={1}>{f.name}</Text>
                      <Bullet value={f.value} target={threshold.hijauMin} color={STATUS[fs].color} height={5} />
                      <Text style={st.meta}>{f.red} dari {f.n} indikator perlu perhatian</Text>
                    </View>
                    <Text style={[st.rankPct, { color: STATUS[fs].color }]}>{pct(f.value)}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* 6. Judul daftar indikator */}
          <View style={[st.rowTop, { marginTop: 4 }]}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={st.section}>
                {filter === "ALL" ? "Semua indikator" : STATUS[filter].label}
              </Text>
              <Text style={st.caption}>Diurutkan dari capaian terendah · ketuk untuk rincian</Text>
            </View>
            {filter !== "ALL" && (
              <Pressable accessibilityRole="button" onPress={() => setFilter("ALL")} hitSlop={8}>
                <Text style={st.link}>Tampilkan semua</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlashList
        data={summary ? list : []}
        keyExtractor={(i) => i.id}
        extraData={{ expanded, threshold, multiFaskes }}
        contentContainerStyle={{ padding: 14, paddingBottom: 28 }}
        refreshing={query.isRefetching}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={header}
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : query.isError ? null : (
            <EmptyState title="Belum ada indikator" description="Coba pilih periode, faskes, atau kategori lain." />
          )
        }
        renderItem={({ item }) => (
          <IndicatorRow
            item={item}
            threshold={threshold}
            multiFaskes={multiFaskes}
            expanded={expanded === item.id}
            onToggle={() => setExpanded(expanded === item.id ? null : item.id)}
          />
        )}
        ListFooterComponent={
          summary ? (
            <Text style={st.footer}>
              Tercapai ≥ {pct(threshold.hijauMin)}
              {threshold.kuningMin !== null ? ` · Ditingkatkan ${pct(threshold.kuningMin)}–${pct(threshold.hijauMin)}` : ""} · Garis
              tegak = batas target{"\n"}Diperbarui{" "}
              {new Date(query.dataUpdatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · tarik
              ke bawah untuk memperbarui
            </Text>
          ) : null
        }
      />
    </View>
  );
}

const st = StyleSheet.create({
  headRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "800", letterSpacing: -0.4, color: colors.text },
  caption: { fontSize: 12, lineHeight: 17, color: colors.muted },
  periodChip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  periodText: { fontSize: 13, fontWeight: "700", color: colors.primary },

  card: { backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  section: { fontSize: 15, lineHeight: 20, fontWeight: "700", color: colors.text },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },

  hero: { backgroundColor: colors.primary, borderRadius: 18, padding: 18, gap: 8 },
  heroLabel: { fontSize: 11, letterSpacing: 1, fontWeight: "700", color: colors.mint },
  heroValue: { fontSize: 48, lineHeight: 56, fontWeight: "800", letterSpacing: -1, color: colors.white, fontVariant: ["tabular-nums"] },
  heroSub: { fontSize: 11, color: colors.mint, opacity: 0.85 },
  heroNote: { fontSize: 12, lineHeight: 18, color: colors.white, opacity: 0.9, marginTop: 4 },

  pill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  pillText: { fontSize: 11, fontWeight: "700" },
  dot: { width: 7, height: 7, borderRadius: 4 },

  track: { width: "100%", borderRadius: 8, overflow: "hidden" },
  marker: { position: "absolute", width: 2, borderRadius: 1, marginLeft: -1 },

  stack: { flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden", gap: 2 },
  legend: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 6, alignItems: "center", gap: 2, minHeight: 56 },
  legendNum: { fontSize: 22, lineHeight: 26, fontWeight: "800", fontVariant: ["tabular-nums"] },
  legendText: { fontSize: 11, fontWeight: "600", color: colors.text },

  kpi: { flex: 1, gap: 6 },
  kpiLabel: { fontSize: 12, fontWeight: "600", color: colors.muted },
  kpiValue: { fontSize: 24, lineHeight: 30, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] },
  meta: { fontSize: 11.5, lineHeight: 16, color: colors.muted, flexShrink: 1, fontVariant: ["tabular-nums"] },

  rankRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  rankNo: { width: 22, height: 22, borderRadius: 11, textAlign: "center", lineHeight: 22, fontSize: 11, fontWeight: "700", color: colors.muted, backgroundColor: colors.soft, overflow: "hidden" },
  rankName: { fontSize: 13, fontWeight: "600", color: colors.text },
  rankPct: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"], minWidth: 56, textAlign: "right" },

  row: { backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10, gap: 8 },
  eyebrow: { fontSize: 10, letterSpacing: 0.6, fontWeight: "700", color: colors.teal },
  rowTitle: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },
  rowPct: { fontSize: 20, lineHeight: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },

  detail: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, gap: 8 },
  detailTitle: { fontSize: 12, fontWeight: "700", color: colors.text },
  trend: { flexDirection: "row", gap: 10, height: 120, alignItems: "flex-end" },
  trendCol: { flex: 1, alignItems: "center", gap: 4, height: "100%" },
  trendBarBox: { flex: 1, width: "70%", justifyContent: "flex-end", backgroundColor: colors.soft, borderRadius: 4 },
  trendVal: { fontSize: 10.5, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
  trendLabel: { fontSize: 10.5, color: colors.muted },

  link: { fontSize: 12, fontWeight: "700", color: colors.teal },
  footer: { fontSize: 11, lineHeight: 17, color: colors.muted, textAlign: "center", marginTop: 6 },
});
