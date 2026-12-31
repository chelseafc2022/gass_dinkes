import { useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, errorText, write } from "../../core/api";
import { format, monthKeys, months } from "../../core/domain";
import { queryClient } from "../../core/query";
import { colors as c } from "../../core/theme";
import { Button, Loading, Message, Section, styles } from "../../components/ui";

type DesaItem = {
  desaId: string;
  kodeDesa: string;
  namaDesa: string;
  isKelurahan: boolean;
  totalTahunan: number;
} & Record<(typeof monthKeys)[number], number>;

type DesaResponse = {
  capaian: {
    id: string;
    tahun: number;
    namaFaskes: string;
    namaKecamatan: string;
  };
  items: DesaItem[];
};

export function DesaBreakdownSection({
  capaianId,
  month,
  locked,
  onSaved,
}: {
  capaianId: string;
  month: number;
  locked: boolean;
  onSaved?: (total: number) => void;
}) {
  const fieldKey = monthKeys[month - 1];
  const [draft, setDraft] = useState<Record<string, string>>({});

  const q = useQuery({
    queryKey: ["capaian-desa", capaianId],
    queryFn: ({ signal }) =>
      api<DesaResponse>(`/capaian/kinerja/${capaianId}/desa`, { signal }),
    enabled: !!capaianId,
  });

  useEffect(() => {
    if (!q.data?.items) return;
    const init: Record<string, string> = {};
    for (const it of q.data.items) {
      const val = Number(it[fieldKey] || 0);
      init[it.desaId] = val > 0 ? String(val) : "";
    }
    setDraft(init);
  }, [q.data?.items, fieldKey]);

  const total = useMemo(() => {
    if (!q.data?.items) return 0;
    return q.data.items.reduce((acc, it) => {
      const raw = (draft[it.desaId] ?? "").trim().replace(",", ".");
      const n = Number(raw);
      return acc + (Number.isFinite(n) && n >= 0 ? n : 0);
    }, 0);
  }, [q.data?.items, draft]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const items = (q.data?.items ?? []).map((it) => {
        const raw = (draft[it.desaId] ?? "").trim().replace(",", ".");
        const n = Number(raw);
        return {
          desaId: it.desaId,
          nilai: Number.isFinite(n) && n >= 0 ? n : 0,
        };
      });
      return write(`/capaian/kinerja/${capaianId}/desa`, {
        bulan: month,
        items,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["capaian-desa", capaianId] }),
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
      onSaved?.(total);
      Alert.alert(
        "Rincian desa tersimpan",
        `Total ${months[month - 1]}: ${format(total)} (otomatis terakumulasi).`,
      );
    },
    onError: (e) => Alert.alert("Gagal menyimpan desa", errorText(e)),
  });

  return (
    <View style={styles.card}>
      <Section
        title={`Rincian per desa · ${months[month - 1]}`}
        subtitle="Nilai bulan ini otomatis diakumulasi dari seluruh desa."
      />
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Message error text={errorText(q.error)} />
      ) : !q.data?.items?.length ? (
        <Message text="Belum ada daftar desa untuk Puskesmas ini." />
      ) : (
        <>
          <View style={ds.totalBox}>
            <Text style={ds.totalLabel}>
              Akumulasi {months[month - 1]} ({q.data.items.length} desa)
            </Text>
            <Text style={ds.totalVal}>{format(total)}</Text>
          </View>
          <View style={ds.list}>
            {q.data.items.map((it) => (
              <View key={it.desaId} style={ds.row}>
                <Text style={ds.name} numberOfLines={1}>
                  {it.namaDesa}
                </Text>
                <TextInput
                  editable={!locked && !saveMutation.isPending}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={c.muted}
                  value={draft[it.desaId] ?? ""}
                  onChangeText={(v) =>
                    setDraft((prev) => ({ ...prev, [it.desaId]: v }))
                  }
                  style={ds.input}
                />
              </View>
            ))}
          </View>
          <Button
            title={
              saveMutation.isPending
                ? "Menyimpan rincian desa…"
                : `Simpan rincian ${months[month - 1]}`
            }
            disabled={locked || saveMutation.isPending}
            onPress={() => saveMutation.mutate()}
          />
        </>
      )}
    </View>
  );
}

const ds = StyleSheet.create({
  totalBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: c.mint,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  totalLabel: { fontSize: 12, fontWeight: "600", color: c.primary },
  totalVal: {
    fontSize: 16,
    fontWeight: "800",
    color: c.primary,
    fontVariant: ["tabular-nums"],
  },
  list: { gap: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 2,
  },
  name: { flex: 1, fontSize: 12.5, color: c.text, fontWeight: "500" },
  input: {
    width: 86,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 38,
    fontSize: 13,
    textAlign: "right",
    color: c.text,
    backgroundColor: c.white,
    fontVariant: ["tabular-nums"],
  },
});
