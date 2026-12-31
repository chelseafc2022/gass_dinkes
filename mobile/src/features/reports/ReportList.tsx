import { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronRight,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react-native";
import { useSession } from "../../core/session";
import {
  allowed,
  canVerify,
  canWrite,
  currentPeriod,
  format,
  monthKeys,
  months,
  type Kind,
  type Report,
} from "../../core/domain";
import { write, errorText } from "../../core/api";
import { queryClient } from "../../core/query";
import {
  Button,
  EmptyState,
  Loading,
  Message,
  Select,
} from "../../components/ui";
import { colors } from "../../core/theme";
import { useReports, useOptions } from "./hooks";

type ReportStatus = "VERIFIED" | "PENDING" | "UNSENT";

const STATUS_META: Record<ReportStatus, { label: string; color: string; bg: string }> = {
  VERIFIED: { label: "Terverifikasi", color: "#047857", bg: colors.mint },
  PENDING: { label: "Menunggu", color: "#B45309", bg: "#FEF3C7" },
  UNSENT: { label: "Belum dikirim", color: colors.muted, bg: colors.soft },
};

const formatValue = (n: number, kind: Kind) =>
  kind === "keuangan" ? `Rp ${format(n)}` : format(n);

function StatusPill({ status }: { status: ReportStatus }) {
  const m = STATUS_META[status];
  return (
    <View style={[st.pill, { backgroundColor: m.bg }]}>
      <View style={[st.dot, { backgroundColor: m.color }]} />
      <Text style={[st.pillText, { color: m.color }]}>{m.label}</Text>
    </View>
  );
}

export default function ReportList({
  verification = false,
}: {
  verification?: boolean;
}) {
  const { user } = useSession();
  const initial = currentPeriod();
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  const [kind, setKind] = useState<Kind>(
    user && allowed(user, "capaian_kinerja") ? "kinerja" : "keuangan",
  );
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState("");
  const [facility, setFacility] = useState("");
  const [statusFilter, setStatusFilter] = useState<ReportStatus | "ALL">("ALL");
  const [onlyPending, setOnlyPending] = useState(verification);

  const selectedMonth = month;
  const other = useReports(kind === "kinerja" ? "keuangan" : "kinerja", year);
  const query = useReports(kind, year, facility);
  const options = useOptions();

  const countPending = (list?: Report[]) =>
    (list ?? []).reduce(
      (n, r) =>
        n + (r.canVerify ? r.verifikasiBulanan.filter((m) => !m.isValidated).length : 0),
      0,
    );

  const mutation = useMutation({
    mutationFn: ({ r, validated, bulan }: { r: Report; validated: boolean; bulan: number }) =>
      write(
        `/capaian/${kind}/${encodeURIComponent(r.id)}/verify`,
        {
          bulan,
          validated,
          nilai: r[monthKeys[bulan - 1]],
          target: r.target,
        },
        "POST",
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
    onError: (e) => Alert.alert("Verifikasi belum tersimpan", errorText(e)),
  });

  const getRowStatus = (r: Report, mNum: number): { status: ReportStatus; submitted: boolean; record?: Report["verifikasiBulanan"][number] } => {
    const rec = r.verifikasiBulanan.find((x) => x.bulan === mNum);
    const submitted = !!rec?.submittedAt || (verification && !!rec);
    if (rec?.isValidated) return { status: "VERIFIED", submitted, record: rec };
    if (submitted) return { status: "PENDING", submitted, record: rec };
    return { status: "UNSENT", submitted: false, record: rec };
  };

  const baseRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (query.data?.data ?? []).filter((r) => {
      const matchSearch =
        !q || `${r.label} ${r.faskes.namaFaskes}`.toLowerCase().includes(q);
      if (!matchSearch) return false;
      if (verification) {
        return onlyPending
          ? r.verifikasiBulanan.some((m) => !m.isValidated)
          : r.verifikasiBulanan.some((m) => m.bulan === month);
      }
      return true;
    });
  }, [query.data, search, verification, month, onlyPending]);

  const statusCounts = useMemo(() => {
    const c: Record<ReportStatus, number> = { VERIFIED: 0, PENDING: 0, UNSENT: 0 };
    if (verification) return c;
    baseRows.forEach((r) => {
      const rec = r.verifikasiBulanan.find((x) => x.bulan === selectedMonth);
      if (rec?.isValidated) c.VERIFIED += 1;
      else if (rec?.submittedAt) c.PENDING += 1;
      else c.UNSENT += 1;
    });
    return c;
  }, [baseRows, verification, selectedMonth]);

  const rows = useMemo(() => {
    if (verification || statusFilter === "ALL") return baseRows;
    return baseRows.filter((r) => {
      const rec = r.verifikasiBulanan.find((x) => x.bulan === selectedMonth);
      if (statusFilter === "VERIFIED") return !!rec?.isValidated;
      if (statusFilter === "PENDING") return !rec?.isValidated && !!rec?.submittedAt;
      return !rec?.isValidated && !rec?.submittedAt;
    });
  }, [baseRows, verification, statusFilter, selectedMonth]);

  if (
    !user ||
    !allowed(user, `capaian_${kind}`) ||
    (verification && !canVerify(user))
  ) {
    return <Message text="Anda tidak memiliki akses ke halaman ini." />;
  }

  const edit = (r?: Report) =>
    router.push({
      pathname: "/report",
      params: {
        kind,
        year: String(year),
        month: String(month),
        ...(r ? { id: r.id, facility: r.faskesId } : {}),
      },
    });

  const canKinerja = allowed(user, "capaian_kinerja");
  const canKeuangan = allowed(user, "capaian_keuangan");
  const kinds: Kind[] = [
    ...(canKinerja ? (["kinerja"] as const) : []),
    ...(canKeuangan ? (["keuangan"] as const) : []),
  ];

  const kindLabel = (k: Kind) => {
    const base = k === "kinerja" ? "Kinerja" : "Keuangan";
    if (!verification) return base;
    const n = countPending(k === kind ? query.data?.data : other.data?.data);
    return n > 0 ? `${base} (${n})` : base;
  };

  const facilityName = facility
    ? options.data?.faskes?.find((f) => f.id === facility)?.namaFaskes
    : undefined;

  const header = (
    <View style={{ gap: 10, paddingBottom: 10 }}>
      {/* Header judul + tombol aksi / periode */}
      <View style={st.headRow}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={st.title}>
            {verification ? "Tinjau & Verifikasi" : "Laporan Bulanan"}
          </Text>
          <Text style={st.caption} numberOfLines={1}>
            {verification
              ? onlyPending
                ? "Antrean laporan menunggu pengesahan"
                : `Semua laporan · ${months[month - 1]} ${year}`
              : `${months[month - 1]} ${year}${facilityName ? ` · ${facilityName}` : ""}`}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {!verification && canWrite(user) && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Input laporan baru"
              onPress={() => edit()}
              style={({ pressed }) => [st.addBtn, pressed && { opacity: 0.75 }]}
            >
              <Plus size={15} color={colors.white} />
              <Text style={st.addBtnText}>Input</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter periode dan faskes"
            accessibilityState={{ expanded: showFilters }}
            onPress={() => setShowFilters(!showFilters)}
            style={({ pressed }) => [
              st.periodChip,
              showFilters && { borderColor: colors.primary, backgroundColor: colors.mint },
              pressed && { opacity: 0.7 },
            ]}
          >
            <SlidersHorizontal size={14} color={colors.primary} />
            <Text style={st.periodText}>
              {months[month - 1].slice(0, 3)} {year}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Segmented control Kinerja / Keuangan */}
      {kinds.length > 1 && (
        <View style={st.segment}>
          {kinds.map((k) => {
            const active = kind === k;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setKind(k)}
                style={[st.segmentItem, active && st.segmentActive]}
              >
                <Text style={[st.segmentText, active && st.segmentTextActive]}>
                  {kindLabel(k)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Mode toggle khusus Verifikasi */}
      {verification && (
        <View style={st.modeRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: onlyPending }}
            onPress={() => setOnlyPending(true)}
            style={[st.modeChip, onlyPending && st.modeChipActive]}
          >
            <Text style={[st.modeText, onlyPending && st.modeTextActive]}>
              Menunggu verifikasi
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: !onlyPending }}
            onPress={() => setOnlyPending(false)}
            style={[st.modeChip, !onlyPending && st.modeChipActive]}
          >
            <Text style={[st.modeText, !onlyPending && st.modeTextActive]}>
              Semua ({months[month - 1].slice(0, 3)})
            </Text>
          </Pressable>
        </View>
      )}

      {/* Search bar */}
      <View style={st.searchBox}>
        <Search size={16} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Cari indikator atau puskesmas..."
          placeholderTextColor={colors.muted}
          accessibilityLabel="Cari indikator atau faskes"
          style={st.searchInput}
        />
        {search.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hapus pencarian"
            onPress={() => setSearch("")}
            hitSlop={8}
          >
            <X size={16} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {/* Filter panel */}
      {showFilters && (
        <View style={st.filterCard}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Select
                compact
                label="Tahun"
                value={String(year)}
                onChange={(v) => setYear(Number(v))}
                items={Array.from({ length: 6 }, (_, i) => ({
                  label: String(initial.year + 1 - i),
                  value: String(initial.year + 1 - i),
                }))}
              />
            </View>
            <View style={{ flex: 1.4 }}>
              <Select
                compact
                label="Bulan"
                value={String(month)}
                onChange={(v) => setMonth(Number(v))}
                items={months.map((label, i) => ({ label, value: String(i + 1) }))}
              />
            </View>
          </View>
          {user.role !== "OPERATOR_PUSKESMAS" && (
            <Select
              compact
              label="Faskes"
              value={facility}
              onChange={setFacility}
              items={[
                { value: "", label: "Semua faskes" },
                ...(options.data?.faskes ?? []).map((f) => ({
                  value: f.id,
                  label: f.namaFaskes,
                })),
              ]}
            />
          )}
        </View>
      )}

      {/* Status strip ringkas pada mode Laporan */}
      {!verification && !!query.data && (
        <View style={st.statusStrip}>
          {(
            [
              { key: "ALL", label: "Semua", count: baseRows.length, color: colors.text },
              { key: "UNSENT", label: "Belum", count: statusCounts.UNSENT, color: colors.muted },
              { key: "PENDING", label: "Menunggu", count: statusCounts.PENDING, color: "#B45309" },
              { key: "VERIFIED", label: "Sah", count: statusCounts.VERIFIED, color: "#047857" },
            ] as const
          ).map((item) => {
            const active = statusFilter === item.key;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setStatusFilter(item.key)}
                style={[st.statusChip, active && st.statusChipActive]}
              >
                <Text style={[st.statusNum, { color: active ? colors.primary : item.color }]}>
                  {item.count}
                </Text>
                <Text style={[st.statusLabel, active && { color: colors.primary }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {query.isError && (
        <>
          <Message error text={errorText(query.error)} />
          <Button secondary title="Coba lagi" onPress={() => void query.refetch()} />
        </>
      )}

      {verification && !!query.data && (
        <Text style={st.caption}>
          Menampilkan {rows.length} laporan {onlyPending ? "yang perlu ditinjau" : `pada ${months[month - 1]} ${year}`}
        </Text>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlashList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 14, paddingBottom: 28 }}
        ListHeaderComponent={header}
        refreshing={query.isRefetching}
        onRefresh={() => void query.refetch()}
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : (
            <EmptyState
              icon={verification ? "shield" : "report"}
              title={verification ? "Antrean verifikasi kosong" : "Belum ada laporan"}
              description={
                verification
                  ? "Semua laporan yang masuk sudah diverifikasi, atau ubah filter untuk melihat riwayat."
                  : "Sesuaikan periode, status, atau kata pencarian untuk menemukan laporan."
              }
            />
          )
        }
        renderItem={({ item: r }) => {
          const pendingMonths = verification
            ? r.verifikasiBulanan.filter((x) => !x.isValidated).map((x) => x.bulan)
            : [];
          const activeMonth =
            verification && onlyPending ? (pendingMonths[0] ?? selectedMonth) : selectedMonth;
          const { status, submitted, record } = getRowStatus(r, activeMonth);
          const canEdit = !verification && canWrite(user);
          const canSign = verification && r.canVerify && submitted;
          const val = r[monthKeys[activeMonth - 1]] ?? 0;
          const pct = r.target > 0 ? Math.min(999, (val / r.target) * 100) : 0;

          const confirm = () =>
            Alert.alert(
              record?.isValidated ? "Batalkan verifikasi?" : "Sahkan laporan?",
              `${r.faskes.namaFaskes}\n${r.label}\nPeriode: ${months[activeMonth - 1]} ${year}\nRealisasi: ${formatValue(val, kind)}\nTarget: ${formatValue(r.target, kind)}`,
              [
                { text: "Kembali", style: "cancel" },
                {
                  text: record?.isValidated ? "Batalkan" : "Sahkan",
                  onPress: () =>
                    mutation.mutate({
                      r,
                      validated: !record?.isValidated,
                      bulan: activeMonth,
                    }),
                },
              ],
            );

          return (
            <Pressable
              accessibilityRole={canEdit ? "button" : undefined}
              disabled={!canEdit}
              onPress={() => edit(r)}
              style={({ pressed }) => [st.card, pressed && canEdit && { opacity: 0.7 }]}
            >
              {/* Baris atas: Faskes + Status */}
              <View style={st.spread}>
                <Text style={st.eyebrow} numberOfLines={1}>
                  {r.faskes.namaFaskes}
                </Text>
                <StatusPill status={status} />
              </View>

              {/* Nama indikator / sub-kegiatan */}
              <Text style={st.itemTitle} numberOfLines={2}>
                {r.label}
              </Text>

              {/* Info bulan pending jika > 1 pada mode Verifikasi */}
              {verification && onlyPending && pendingMonths.length > 1 && (
                <Text style={st.pendingNote}>
                  {pendingMonths.length} bulan menunggu ({pendingMonths.map((b) => months[b - 1].slice(0, 3)).join(", ")})
                </Text>
              )}

              {/* Kotak angka statistik */}
              <View style={st.numRow}>
                <View style={st.numCol}>
                  <Text style={st.numLabel}>{months[activeMonth - 1]}</Text>
                  <Text style={st.numVal} numberOfLines={1}>
                    {submitted ? formatValue(val, kind) : "—"}
                  </Text>
                </View>
                <View style={st.numDivider} />
                <View style={st.numCol}>
                  <Text style={st.numLabel}>Target tahunan</Text>
                  <Text style={st.numVal} numberOfLines={1}>
                    {formatValue(r.target, kind)}
                  </Text>
                </View>
                <View style={st.numDivider} />
                <View style={[st.numCol, { flex: 0.7 }]}>
                  <Text style={st.numLabel}>Capaian</Text>
                  <Text
                    style={[
                      st.numVal,
                      { color: submitted ? colors.primary : colors.muted },
                    ]}
                  >
                    {submitted ? `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(pct)}%` : "—"}
                  </Text>
                </View>
              </View>

              {/* Progress bar */}
              {submitted && (
                <View style={st.track}>
                  <View
                    style={[
                      st.fill,
                      {
                        width: `${Math.max(2, Math.min(100, pct))}%`,
                        backgroundColor: record?.isValidated ? "#047857" : colors.teal,
                      },
                    ]}
                  />
                </View>
              )}

              {/* Footer aksi */}
              <View style={st.footerRow}>
                <Text style={st.meta} numberOfLines={1}>
                  {record?.verifiedBy
                    ? `Diperiksa oleh ${record.verifiedBy.name}`
                    : verification
                      ? `Periode ${months[activeMonth - 1]} ${year}`
                      : "Ketuk untuk isi atau koreksi"}
                </Text>

                {canSign ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={mutation.isPending || query.isFetching}
                    onPress={confirm}
                    style={({ pressed }) => [
                      st.verifyBtn,
                      record?.isValidated && st.verifyBtnUndo,
                      (mutation.isPending || pressed) && { opacity: 0.7 },
                    ]}
                  >
                    <CheckCircle2
                      size={14}
                      color={record?.isValidated ? colors.primary : colors.white}
                    />
                    <Text
                      style={[
                        st.verifyBtnText,
                        record?.isValidated && { color: colors.primary },
                      ]}
                    >
                      {record?.isValidated ? "Batalkan" : "Sahkan"}
                    </Text>
                  </Pressable>
                ) : (
                  canEdit && <ChevronRight size={16} color={colors.teal} />
                )}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  headRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "800", letterSpacing: -0.4, color: colors.text },
  caption: { fontSize: 12, lineHeight: 17, color: colors.muted },

  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 38, paddingHorizontal: 12, borderRadius: 19, backgroundColor: colors.primary },
  addBtnText: { fontSize: 13, fontWeight: "700", color: colors.white },
  periodChip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: 11, borderRadius: 19, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  periodText: { fontSize: 12.5, fontWeight: "700", color: colors.primary },

  segment: { flexDirection: "row", backgroundColor: colors.soft, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: colors.border },
  segmentItem: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: "center" },
  segmentActive: { backgroundColor: colors.white, shadowColor: colors.primary, shadowOpacity: 0.06, shadowRadius: 4, elevation: 1 },
  segmentText: { fontSize: 13, fontWeight: "600", color: colors.muted },
  segmentTextActive: { color: colors.primary, fontWeight: "700" },

  modeRow: { flexDirection: "row", gap: 8 },
  modeChip: { flex: 1, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, alignItems: "center" },
  modeChipActive: { borderColor: colors.primary, backgroundColor: colors.mint },
  modeText: { fontSize: 12, fontWeight: "600", color: colors.muted },
  modeTextActive: { color: colors.primary, fontWeight: "700" },

  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, minHeight: 42 },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.text, paddingVertical: 8 },

  filterCard: { backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 8 },

  statusStrip: { flexDirection: "row", gap: 6 },
  statusChip: { flex: 1, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 4, alignItems: "center" },
  statusChipActive: { borderColor: colors.primary, backgroundColor: colors.mint },
  statusNum: { fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"] },
  statusLabel: { fontSize: 11, fontWeight: "600", color: colors.muted },

  card: { backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 10, gap: 8 },
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  eyebrow: { flex: 1, fontSize: 10.5, letterSpacing: 0.4, fontWeight: "700", color: colors.teal },
  itemTitle: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },
  pendingNote: { fontSize: 11, fontWeight: "600", color: "#B45309", backgroundColor: "#FEF3C7", alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },

  pill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 11, fontWeight: "700" },

  numRow: { flexDirection: "row", backgroundColor: colors.background, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingVertical: 7, paddingHorizontal: 8, alignItems: "center" },
  numCol: { flex: 1, alignItems: "center", gap: 1 },
  numDivider: { width: 1, height: 22, backgroundColor: colors.border },
  numLabel: { fontSize: 10, color: colors.muted },
  numVal: { fontSize: 12.5, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },

  track: { height: 5, borderRadius: 3, backgroundColor: "#E8EEEC", overflow: "hidden" },
  fill: { height: 5, borderRadius: 3 },

  footerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 2 },
  meta: { flex: 1, fontSize: 11.5, color: colors.muted },

  verifyBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: colors.primary },
  verifyBtnUndo: { backgroundColor: colors.mint },
  verifyBtnText: { fontSize: 12, fontWeight: "700", color: colors.white },
});
