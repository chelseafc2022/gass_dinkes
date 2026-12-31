import { useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, Landmark, Pencil, Eye } from "lucide-react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, errorText, write } from "../core/api";
import {
  bludMonthKeys,
  canWrite,
  currentPeriod,
  type BludMonthKey,
  type BludResponse,
  type BludRow,
  type BludSeries,
} from "../core/domain";
import { queryClient } from "../core/query";
import { useSession } from "../core/session";
import { colors as c } from "../core/theme";
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Loading,
  Message,
  Page,
  Select,
  styles,
} from "../components/ui";

const rupiah = (n: number) =>
  `Rp ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(n))}`;

const compactRp = (n: number) => {
  const abs = Math.abs(n);
  const f = (v: number, s: string) =>
    `Rp ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(v)} ${s}`;
  if (abs >= 1e12) return f(n / 1e12, "T");
  if (abs >= 1e9) return f(n / 1e9, "M");
  if (abs >= 1e6) return f(n / 1e6, "jt");
  return rupiah(n);
};

const pct = (n: number) =>
  `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(n)}%`;

type DraftForm = {
  target: string;
} & Record<BludMonthKey, string>;

function toDraft(s: BludSeries): DraftForm {
  const out = { target: s.target ? String(Math.round(s.target)) : "" } as DraftForm;
  for (const m of bludMonthKeys) {
    out[m.key] = s[m.key] ? String(Math.round(s[m.key])) : "";
  }
  return out;
}

function parseMoney(v: string): number {
  const clean = String(v || "").replace(/[^\d.]/g, "");
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function sumDraft(d: DraftForm): number {
  return bludMonthKeys.reduce((acc, m) => acc + parseMoney(d[m.key]), 0);
}

export default function BludScreen() {
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const now = currentPeriod();
  const isReadOnly = !user || !canWrite(user);
  const isOperator = user?.role === "OPERATOR_PUSKESMAS";

  const [tahun, setTahun] = useState(String(now.year));
  const [jenisFaskes, setJenisFaskes] = useState("ALL");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<BludRow | null>(null);
  const [pendDraft, setPendDraft] = useState<DraftForm | null>(null);
  const [belDraft, setBelDraft] = useState<DraftForm | null>(null);

  const q = useQuery({
    queryKey: ["blud", user?.id, tahun, jenisFaskes],
    queryFn: ({ signal }) =>
      api<BludResponse>(
        `/blud?tahun=${encodeURIComponent(tahun)}${
          !isOperator && jenisFaskes !== "ALL"
            ? `&jenisFaskes=${encodeURIComponent(jenisFaskes)}`
            : ""
        }`,
        { signal },
      ),
    enabled: !!user,
  });

  const rows = useMemo(() => {
    const raw = q.data?.data ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return raw;
    return raw.filter(
      (r) =>
        r.namaFaskes.toLowerCase().includes(term) ||
        r.namaKecamatan.toLowerCase().includes(term),
    );
  }, [q.data?.data, search]);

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

  const openEditor = (row: BludRow) => {
    setEditing(row);
    setPendDraft(toDraft(row.pendapatan));
    setBelDraft(toDraft(row.belanja));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!editing || !pendDraft || !belDraft) return;
      const build = (jenis: "PENDAPATAN" | "BELANJA", d: DraftForm) => {
        const body: Record<string, unknown> = {
          faskesId: editing.faskesId,
          tahun: Number(tahun),
          jenis,
          target: parseMoney(d.target),
        };
        for (const m of bludMonthKeys) body[m.key] = parseMoney(d[m.key]);
        return body;
      };
      await Promise.all([
        write("/blud", build("PENDAPATAN", pendDraft), "PUT"),
        write("/blud", build("BELANJA", belDraft), "PUT"),
      ]);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["blud"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-blud"] }),
      ]);
      Alert.alert("Tersimpan", `Realisasi BLUD ${editing?.namaFaskes} diperbarui.`);
      setEditing(null);
    },
    onError: (e) => Alert.alert("Gagal menyimpan", errorText(e)),
  });

  const livePend = pendDraft ? sumDraft(pendDraft) : 0;
  const liveBel = belDraft ? sumDraft(belDraft) : 0;
  const liveSaldo = livePend - liveBel;
  const liveRasio = livePend > 0 ? (liveBel / livePend) * 100 : 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View
        style={[
          ls.header,
          {
            paddingTop:
              Platform.OS === "android"
                ? Math.max(insets.top, 24) + 10
                : insets.top + 8,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          onPress={() => router.back()}
          style={ls.backBtn}
        >
          <ChevronLeft size={22} color={c.text} />
        </Pressable>
        <Text style={ls.headerTitle} numberOfLines={1}>
          Realisasi BLUD
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <Page
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 18 },
        ]}
      >
        <View style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Landmark size={18} color={c.primary} />
            <Text style={styles.h2}>Pendapatan & Belanja BLUD ({tahun})</Text>
          </View>
          <Message text="Terpisah dari serapan anggaran Sub Kegiatan. Pantau pendapatan dan belanja dari pendapatan tersebut." />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Select
                compact
                label="Tahun"
                value={tahun}
                onChange={setTahun}
                items={["2025", "2026", "2027"].map((y) => ({
                  label: y,
                  value: y,
                }))}
              />
            </View>
            {!isOperator && (
              <View style={{ flex: 1.4 }}>
                <Select
                  compact
                  label="Jenis Faskes"
                  value={jenisFaskes}
                  onChange={setJenisFaskes}
                  items={[
                    { label: "Semua BLUD", value: "ALL" },
                    { label: "Puskesmas", value: "PUSKESMAS" },
                    { label: "Rumah Sakit", value: "RUMAH_SAKIT" },
                  ]}
                />
              </View>
            )}
          </View>
          {!isOperator && (
            <Field
              label="Cari fasilitas"
              value={search}
              onChangeText={setSearch}
              placeholder="Ketik nama puskesmas / RSUD..."
            />
          )}
        </View>

        {/* 4 KPI cards (2x2 grid) */}
        <View style={ls.grid}>
          <View style={ls.kpi}>
            <Text style={ls.kpiLabel}>TOTAL PENDAPATAN</Text>
            <Text style={[ls.kpiVal, { color: c.primary }]}>
              {compactRp(s.totalPendapatan)}
            </Text>
            <Text style={ls.kpiSub}>
              Target {compactRp(s.totalTargetPendapatan)} ({pct(s.persenPendapatan)})
            </Text>
          </View>
          <View style={ls.kpi}>
            <Text style={ls.kpiLabel}>TOTAL BELANJA</Text>
            <Text style={[ls.kpiVal, { color: "#0284C7" }]}>
              {compactRp(s.totalBelanja)}
            </Text>
            <Text style={ls.kpiSub}>
              Pagu {compactRp(s.totalTargetBelanja)} ({pct(s.persenBelanja)})
            </Text>
          </View>
          <View style={ls.kpi}>
            <Text style={ls.kpiLabel}>RASIO BELANJA</Text>
            <Text style={ls.kpiVal}>{pct(s.rasioBelanja)}</Text>
            <Text style={ls.kpiSub}>
              {s.faskesSudahInput}/{s.totalFaskes} faskes terisi
            </Text>
          </View>
          <View style={ls.kpi}>
            <Text style={ls.kpiLabel}>SISA SALDO</Text>
            <Text
              style={[
                ls.kpiVal,
                { color: s.sisaSaldo < 0 ? c.danger : "#15803D" },
              ]}
            >
              {compactRp(s.sisaSaldo)}
            </Text>
            <Text style={ls.kpiSub}>
              {s.sisaSaldo < 0 ? "Defisit" : "Surplus"}
            </Text>
          </View>
        </View>

        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <View style={styles.card}>
            <Message error text={errorText(q.error)} />
            <Button
              secondary
              title="Coba lagi"
              onPress={() => void q.refetch()}
            />
          </View>
        ) : rows.length === 0 ? (
          <EmptyState
            title="Tidak ada faskes BLUD"
            description="Coba ubah filter pencarian atau jenis fasilitas."
          />
        ) : (
          rows.map((r) => (
            <View key={r.faskesId} style={styles.card}>
              <View style={ls.rowTop}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.h2}>{r.namaFaskes}</Text>
                  <Badge
                    tone={r.jenisFaskes === "RUMAH_SAKIT" ? "neutral" : "success"}
                    text={
                      r.jenisFaskes === "RUMAH_SAKIT" ? "RSUD" : "Puskesmas"
                    }
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openEditor(r)}
                  style={ls.actionBtn}
                >
                  {isReadOnly ? (
                    <Eye size={14} color={c.primary} />
                  ) : (
                    <Pencil size={14} color={c.primary} />
                  )}
                  <Text style={ls.actionText}>
                    {isReadOnly ? "Rincian" : "Input"}
                  </Text>
                </Pressable>
              </View>

              <View style={ls.numsRow}>
                <View style={{ flex: 1 }}>
                  <Text style={ls.numLabel}>Pendapatan</Text>
                  <Text style={[ls.numVal, { color: c.primary }]}>
                    {compactRp(r.pendapatan.total)}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={ls.numLabel}>Belanja</Text>
                  <Text style={ls.numVal}>{compactRp(r.belanja.total)}</Text>
                </View>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={ls.numLabel}>Sisa Saldo</Text>
                  <Text
                    style={[
                      ls.numVal,
                      { color: r.sisaSaldo < 0 ? c.danger : "#15803D" },
                    ]}
                  >
                    {compactRp(r.sisaSaldo)}
                  </Text>
                </View>
              </View>
              <Text style={styles.muted}>
                Rasio belanja terhadap pendapatan: {pct(r.rasioBelanja)}
              </Text>
            </View>
          ))
        )}
      </Page>

      {/* Modal Input / Rincian */}
      <Modal
        visible={!!editing}
        animationType="slide"
        onRequestClose={() => setEditing(null)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: c.background }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={[
              ls.header,
              {
                paddingTop:
                  Platform.OS === "android"
                    ? Math.max(insets.top, 24) + 10
                    : insets.top + 8,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => setEditing(null)}
              style={ls.backBtn}
            >
              <ChevronLeft size={22} color={c.text} />
            </Pressable>
            <Text style={ls.headerTitle} numberOfLines={1}>
              {editing?.namaFaskes}
            </Text>
            <View style={{ width: 36 }} />
          </View>

          {pendDraft && belDraft && (
            <ScrollView
              contentContainerStyle={[
                styles.content,
                { paddingBottom: Math.max(insets.bottom, 20) + 20 },
              ]}
              keyboardShouldPersistTaps="handled"
            >
              <View style={ls.grid}>
                <View style={ls.kpi}>
                  <Text style={ls.kpiLabel}>TOTAL PENDAPATAN</Text>
                  <Text style={[ls.kpiVal, { color: c.primary }]}>
                    {compactRp(livePend)}
                  </Text>
                </View>
                <View style={ls.kpi}>
                  <Text style={ls.kpiLabel}>TOTAL BELANJA</Text>
                  <Text style={[ls.kpiVal, { color: "#0284C7" }]}>
                    {compactRp(liveBel)}
                  </Text>
                </View>
                <View style={ls.kpi}>
                  <Text style={ls.kpiLabel}>RASIO</Text>
                  <Text style={ls.kpiVal}>{pct(liveRasio)}</Text>
                </View>
                <View style={ls.kpi}>
                  <Text style={ls.kpiLabel}>SISA SALDO</Text>
                  <Text
                    style={[
                      ls.kpiVal,
                      { color: liveSaldo < 0 ? c.danger : "#15803D" },
                    ]}
                  >
                    {compactRp(liveSaldo)}
                  </Text>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.h2}>Target Tahunan (RBA {tahun})</Text>
                <Field
                  label="Target Pendapatan (Rp)"
                  editable={!isReadOnly}
                  keyboardType="number-pad"
                  value={pendDraft.target}
                  onChangeText={(v) => setPendDraft({ ...pendDraft, target: v })}
                  placeholder="0"
                />
                <Field
                  label="Pagu Belanja (Rp)"
                  editable={!isReadOnly}
                  keyboardType="number-pad"
                  value={belDraft.target}
                  onChangeText={(v) => setBelDraft({ ...belDraft, target: v })}
                  placeholder="0"
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.h2}>Realisasi Bulanan (Rp)</Text>
                <View style={ls.monthHeader}>
                  <Text style={[ls.monthName, { color: c.muted }]}>Bulan</Text>
                  <Text style={[ls.monthColTitle, { color: c.primary }]}>
                    Pendapatan
                  </Text>
                  <Text style={[ls.monthColTitle, { color: "#0284C7" }]}>
                    Belanja
                  </Text>
                </View>
                {bludMonthKeys.map((m) => (
                  <View key={m.key} style={ls.monthRow}>
                    <Text style={ls.monthName}>{m.label.slice(0, 3)}</Text>
                    <TextInput
                      editable={!isReadOnly}
                      keyboardType="number-pad"
                      placeholder="0"
                      placeholderTextColor={c.muted}
                      value={pendDraft[m.key]}
                      onChangeText={(v) =>
                        setPendDraft({ ...pendDraft, [m.key]: v })
                      }
                      style={ls.monthInput}
                    />
                    <TextInput
                      editable={!isReadOnly}
                      keyboardType="number-pad"
                      placeholder="0"
                      placeholderTextColor={c.muted}
                      value={belDraft[m.key]}
                      onChangeText={(v) =>
                        setBelDraft({ ...belDraft, [m.key]: v })
                      }
                      style={ls.monthInput}
                    />
                  </View>
                ))}
              </View>

              {!isReadOnly && (
                <Button
                  title={
                    saveMutation.isPending
                      ? "Menyimpan…"
                      : "Simpan Realisasi BLUD"
                  }
                  disabled={saveMutation.isPending}
                  onPress={() => saveMutation.mutate()}
                />
              )}
              <Button
                secondary
                title={isReadOnly ? "Tutup" : "Batal"}
                onPress={() => setEditing(null)}
              />
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const ls = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 12,
    backgroundColor: c.white,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  headerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "700",
    color: c.text,
    textAlign: "center",
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  kpi: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: c.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    padding: 12,
    gap: 3,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
    color: c.muted,
  },
  kpiVal: {
    fontSize: 17,
    fontWeight: "800",
    color: c.text,
    fontVariant: ["tabular-nums"],
  },
  kpiSub: { fontSize: 11, color: c.muted },
  rowTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: c.mint,
  },
  actionText: { fontSize: 12, fontWeight: "700", color: c.primary },
  numsRow: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  numLabel: { fontSize: 10.5, color: c.muted },
  numVal: {
    fontSize: 13,
    fontWeight: "800",
    color: c.text,
    fontVariant: ["tabular-nums"],
  },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 4,
  },
  monthColTitle: { flex: 1, fontSize: 11, fontWeight: "700" },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  monthName: { width: 42, fontSize: 12, fontWeight: "700", color: c.text },
  monthInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 7,
    minHeight: 38,
    fontSize: 12.5,
    color: c.text,
    backgroundColor: c.white,
    fontVariant: ["tabular-nums"],
  },
});
