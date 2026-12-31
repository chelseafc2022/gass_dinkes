import { useCallback } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { FlashList } from "@shopify/flash-list";
import { Send, Trash2 } from "lucide-react-native";
import { useSession } from "../../core/session";
import { allowed, canWrite, months, format } from "../../core/domain";
import { errorText } from "../../core/api";
import { listDrafts, deleteDraft } from "../../features/drafts/storage";
import {
  EmptyState,
  Loading,
  Message,
} from "../../components/ui";
import { colors } from "../../core/theme";

const formatTime = (ms: number) =>
  new Date(ms).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function Drafts() {
  const { user } = useSession();
  const query = useQuery({
    queryKey: ["drafts", user?.id],
    queryFn: () => listDrafts(user!.id),
    enabled: !!user,
    networkMode: "always",
    staleTime: 0,
  });
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  if (!user || !canWrite(user)) {
    return <Message text="Draf tidak tersedia untuk akun ini." />;
  }

  const items = query.data?.filter((d) => allowed(user, `capaian_${d.kind}`)) ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlashList
        data={items}
        keyExtractor={(d) => String(d.slot)}
        contentContainerStyle={{ padding: 14, paddingBottom: 28 }}
        refreshing={query.isRefetching}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={
          <View style={{ gap: 8, paddingBottom: 12 }}>
            <View style={st.headRow}>
              <View style={{ flex: 1 }}>
                <Text accessibilityRole="header" style={st.title}>
                  Draf Lapangan
                </Text>
                <Text style={st.caption}>
                  Tersimpan di perangkat hingga 7 hari sebelum dikirim
                </Text>
              </View>
              <View style={st.countChip}>
                <Text style={st.countText}>{items.length} draf</Text>
              </View>
            </View>
            {query.isError && <Message error text={errorText(query.error)} />}
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : (
            <EmptyState
              icon="draft"
              title="Draf Anda masih kosong"
              description="Saat menginput laporan di lapangan, pilih Simpan sebagai draf untuk melanjutkannya di sini."
            />
          )
        }
        renderItem={({ item: d }) => {
          const isKeuangan = d.kind === "keuangan";
          const valText = isKeuangan
            ? `Rp ${format(d.input.nilai)}`
            : format(d.input.nilai);
          const targetText =
            d.input.target !== undefined
              ? isKeuangan
                ? `Rp ${format(d.input.target)}`
                : format(d.input.target)
              : null;

          return (
            <View style={st.card}>
              <View style={st.spread}>
                <Text style={st.eyebrow}>
                  {isKeuangan ? "KEUANGAN" : "KINERJA"} · {months[d.input.bulan - 1].toUpperCase()} {d.input.tahun}
                </Text>
                <View style={st.pill}>
                  <View style={st.dot} />
                  <Text style={st.pillText}>Belum dikirim</Text>
                </View>
              </View>

              <Text style={st.itemTitle} numberOfLines={2}>
                {d.label}
              </Text>

              <View style={st.numRow}>
                <View style={st.numCol}>
                  <Text style={st.numLabel}>Realisasi</Text>
                  <Text style={st.numVal} numberOfLines={1}>
                    {valText}
                  </Text>
                </View>
                {targetText !== null && (
                  <>
                    <View style={st.numDivider} />
                    <View style={st.numCol}>
                      <Text style={st.numLabel}>Target tahunan</Text>
                      <Text style={st.numVal} numberOfLines={1}>
                        {targetText}
                      </Text>
                    </View>
                  </>
                )}
              </View>

              <Text style={st.meta}>Disimpan {formatTime(d.savedAt)}</Text>

              <View style={st.actionRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: "/report",
                      params: {
                        kind: d.kind,
                        year: String(d.input.tahun),
                        month: String(d.input.bulan),
                        draft: String(d.slot),
                      },
                    })
                  }
                  style={({ pressed }) => [st.primaryBtn, pressed && { opacity: 0.75 }]}
                >
                  <Send size={14} color={colors.white} />
                  <Text style={st.primaryBtnText}>Tinjau & kirim</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hapus draf"
                  onPress={() =>
                    Alert.alert(
                      "Hapus draf?",
                      "Draf ini belum dikirim ke server.",
                      [
                        { text: "Batal", style: "cancel" },
                        {
                          text: "Hapus",
                          style: "destructive",
                          onPress: () => {
                            void deleteDraft(user.id, d.slot)
                              .then(() => refetch())
                              .catch((e) =>
                                Alert.alert("Gagal menghapus", errorText(e)),
                              );
                          },
                        },
                      ],
                    )
                  }
                  style={({ pressed }) => [st.deleteBtn, pressed && { opacity: 0.7 }]}
                >
                  <Trash2 size={15} color={colors.danger} />
                  <Text style={st.deleteBtnText}>Hapus</Text>
                </Pressable>
              </View>
            </View>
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
  countChip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: colors.mint, justifyContent: "center" },
  countText: { fontSize: 12.5, fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] },

  card: { backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 10, gap: 8 },
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  eyebrow: { flex: 1, fontSize: 10.5, letterSpacing: 0.4, fontWeight: "700", color: colors.teal },
  itemTitle: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },

  pill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, backgroundColor: "#FEF3C7" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#B45309" },
  pillText: { fontSize: 11, fontWeight: "700", color: "#B45309" },

  numRow: { flexDirection: "row", backgroundColor: colors.background, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingVertical: 7, paddingHorizontal: 8, alignItems: "center" },
  numCol: { flex: 1, alignItems: "center", gap: 1 },
  numDivider: { width: 1, height: 22, backgroundColor: colors.border },
  numLabel: { fontSize: 10, color: colors.muted },
  numVal: { fontSize: 13, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },

  meta: { fontSize: 11.5, color: colors.muted },

  actionRow: { flexDirection: "row", gap: 8, paddingTop: 2 },
  primaryBtn: { flex: 1, minHeight: 40, borderRadius: 10, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  primaryBtnText: { fontSize: 13, fontWeight: "700", color: colors.white },
  deleteBtn: { minHeight: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: "#FECACA", backgroundColor: "#FEECEB", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  deleteBtnText: { fontSize: 12.5, fontWeight: "700", color: colors.danger },
});
