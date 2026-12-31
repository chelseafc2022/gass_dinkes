import { useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileCheck2,
  FilePenLine,
  FileText,
  Globe,
  HelpCircle,
  Info,
  LogOut,
  Scale,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react-native";
import { useSession } from "../../core/session";
import { api, apiBase, errorText } from "../../core/api";
import { allowed, canVerify, currentPeriod, months } from "../../core/domain";
import { useReports } from "../../features/reports/hooks";
import { listDrafts } from "../../features/drafts/storage";
import { Badge, Loading } from "../../components/ui";
import { colors as c } from "../../core/theme";

type ManualBook = {
  id: string;
  title: string;
  description: string | null;
  targetRole: string;
  fileName: string;
  fileSize: number;
  updatedAt: string;
};

type ModalKey =
  | "manual"
  | "schedule"
  | "rules"
  | "executive_guide"
  | "web_portal"
  | "privacy"
  | "terms"
  | "about"
  | null;

const roleNames: Record<string, string> = {
  ADMIN_DINKES: "Admin Dinas Kesehatan",
  AKUN_BIDANG: "Admin Bidang",
  AKUN_SEKSI: "Admin Seksi",
  OPERATOR_PUSKESMAS: "Operator Puskesmas",
  KEPALA_DINAS: "Kepala Dinas",
};

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function InfoRow({
  icon: Icon,
  title,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
}) {
  return (
    <View style={s.infoRow}>
      <View style={s.iconBox}>
        <Icon size={17} color={c.teal} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.label}>{title}</Text>
        <Text style={s.detail}>{detail}</Text>
      </View>
    </View>
  );
}

function MenuRow({
  icon: Icon,
  title,
  subtitle,
  badge,
  onPress,
  isLast,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  badge?: string;
  onPress: () => void;
  isLast?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.menuRow,
        !isLast && s.menuDivider,
        pressed && { opacity: 0.65 },
      ]}
    >
      <View style={s.iconBox}>
        <Icon size={17} color={c.teal} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.label}>{title}</Text>
        {subtitle && <Text style={s.detail}>{subtitle}</Text>}
      </View>
      {badge && (
        <View style={s.menuBadge}>
          <Text style={s.menuBadgeText}>{badge}</Text>
        </View>
      )}
      <ChevronRight size={16} color={c.muted} />
    </Pressable>
  );
}

export default function Account() {
  const { user, logout } = useSession();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<ModalKey>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const period = currentPeriod();
  const kinerjaQuery = useReports("kinerja", period.year);
  const keuanganQuery = useReports("keuangan", period.year);

  const draftsQuery = useQuery({
    queryKey: ["drafts", user?.id],
    queryFn: () => listDrafts(user!.id),
    enabled: !!user && user.role === "OPERATOR_PUSKESMAS",
  });

  const manualBooksQuery = useQuery<ManualBook[]>({
    queryKey: ["manual-books", user?.id, user?.role],
    queryFn: () => api("/manual-books?role=mine"),
    enabled: !!user && modal === "manual",
    retry: false,
  });

  if (!user) return null;

  const countPending = (
    rows?: {
      canVerify?: boolean;
      verifikasiBulanan: { bulan: number; isValidated: boolean }[];
    }[],
  ) =>
    (rows ?? []).reduce(
      (n, r) =>
        n +
        (r.canVerify
          ? r.verifikasiBulanan.filter((m) => !m.isValidated).length
          : 0),
      0,
    );

  const pendingTotal =
    countPending(kinerjaQuery.data?.data) +
    countPending(keuanganQuery.data?.data);

  const currentMonthOpen =
    kinerjaQuery.data?.months?.find((m) => m.bulan === period.month)?.open ??
    keuanganQuery.data?.months?.find((m) => m.bulan === period.month)?.open;

  const draftCount =
    draftsQuery.data?.filter((d) => allowed(user, `capaian_${d.kind}`))
      .length ?? 0;

  async function openPdf(item: ManualBook) {
    setOpeningId(item.id);
    try {
      const { ticket } = await api<{ ticket: string }>(
        `/manual-books/${item.id}/ticket`,
      );
      const url = `${apiBase()}/manual-books/${item.id}/file?ticket=${encodeURIComponent(ticket)}`;
      await Linking.openURL(url);
    } catch (e) {
      Alert.alert("Gagal membuka PDF", errorText(e));
    } finally {
      setOpeningId(null);
    }
  }

  function confirmLogout() {
    Alert.alert(
      "Keluar dari GASS?",
      "Draf yang belum terkirim akan dihapus dari perangkat.",
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Keluar & hapus draf",
          style: "destructive",
          onPress: () => {
            setBusy(true);
            void logout()
              .catch((e) => Alert.alert("Belum dapat keluar", errorText(e)))
              .finally(() => setBusy(false));
          },
        },
      ],
    );
  }

  const isOperator = user.role === "OPERATOR_PUSKESMAS";
  const isVerifier = canVerify(user);
  const isAdmin = user.role === "ADMIN_DINKES";
  const isKadis = user.role === "KEPALA_DINAS";

  const modalTitle: Record<Exclude<ModalKey, null>, string> = {
    manual: isOperator
      ? "Manual Book Operator PKM"
      : isKadis
        ? "Manual Book Pimpinan"
        : "Manual Book & Panduan",
    schedule: `Jadwal Input · ${months[period.month - 1]} ${period.year}`,
    rules: "Aturan Penilaian & Periode",
    executive_guide: "Panduan Statistik Eksekutif",
    web_portal: "Portal Web Admin GASS",
    privacy: "Kebijakan Privasi",
    terms: "Syarat & Ketentuan",
    about: "Tentang Aplikasi GASS",
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={s.page}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={s.headRow}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={s.title}>
            Profil Saya
          </Text>
          <Text style={s.detail}>Informasi akun, panduan, dan kebijakan</Text>
        </View>
        <View style={s.statusChip}>
          <View style={s.statusDot} />
          <Text style={s.statusText}>Terhubung</Text>
        </View>
      </View>

      {/* Kartu Identitas */}
      <View style={s.card}>
        <View style={s.identity}>
          <View style={s.avatar}>
            <Text style={s.initials}>
              {user.name
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((n) => n[0])
                .join("")
                .toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={s.name}>{user.name}</Text>
            <Badge text={roleNames[user.role] ?? user.role} />
          </View>
        </View>
        <View style={s.divider} />
        {user.seksi?.namaSeksi && (
          <InfoRow
            icon={Building2}
            title="Seksi / Sub Bagian"
            detail={user.seksi.namaSeksi}
          />
        )}
        {user.bidang?.namaBidang && (
          <InfoRow
            icon={Building2}
            title="Bidang Pengampu"
            detail={user.bidang.namaBidang}
          />
        )}
        <InfoRow
          icon={Building2}
          title="Instansi / Unit Kerja"
          detail={
            user.faskes?.namaFaskes ?? "Dinas Kesehatan Kabupaten Konawe Selatan"
          }
        />
      </View>

      {/* Menu Khusus Peran */}
      <Text style={s.groupLabel}>MENU PERAN ANDA</Text>
      <View style={s.card}>
        {isOperator && (
          <>
            <MenuRow
              icon={BookOpen}
              title="Manual Book Operator PKM"
              subtitle="Dokumen panduan pengisian kinerja & keuangan (PDF)"
              onPress={() => setModal("manual")}
            />
            <MenuRow
              icon={CalendarClock}
              title="Jadwal & Batas Input Bulan Ini"
              subtitle={
                currentMonthOpen === undefined
                  ? `Periode ${months[period.month - 1]} ${period.year}`
                  : currentMonthOpen
                    ? `${months[period.month - 1]} ${period.year} sedang dibuka`
                    : `${months[period.month - 1]} ${period.year} sudah ditutup`
              }
              badge={
                currentMonthOpen === undefined
                  ? undefined
                  : currentMonthOpen
                    ? "Buka"
                    : "Tutup"
              }
              onPress={() => setModal("schedule")}
            />
            <MenuRow
              icon={FilePenLine}
              title="Draf Tersimpan di Perangkat"
              subtitle="Kelola laporan lapangan yang belum dikirim"
              badge={`${draftCount}`}
              onPress={() => router.push("/(tabs)/drafts")}
              isLast
            />
          </>
        )}

        {isVerifier && (
          <>
            <MenuRow
              icon={FileCheck2}
              title={
                isAdmin ? "Antrean Verifikasi Global" : "Antrean Verifikasi Saya"
              }
              subtitle="Tinjau dan sahkan laporan puskesmas yang masuk"
              badge={pendingTotal > 0 ? `${pendingTotal}` : "0"}
              onPress={() => router.push("/(tabs)/verify")}
            />
            <MenuRow
              icon={BookOpen}
              title={
                isAdmin
                  ? "Manual Book & Panduan Admin"
                  : "Manual Book & Panduan Verifikator"
              }
              subtitle="Buka dokumen panduan PDF sesuai peran Anda"
              onPress={() => setModal("manual")}
              isLast={!isAdmin}
            />
            {isAdmin && (
              <MenuRow
                icon={Globe}
                title="Pengelolaan Master & Pengguna"
                subtitle="Atur data master, SIMPEG, dan upload manual book di web"
                onPress={() => setModal("web_portal")}
                isLast
              />
            )}
          </>
        )}

        {isKadis && (
          <>
            <MenuRow
              icon={BarChart3}
              title="Ringkasan Eksekutif Periode Ini"
              subtitle="Lihat capaian kinerja dan faskes perlu pembinaan"
              onPress={() => router.push("/(tabs)")}
            />
            <MenuRow
              icon={HelpCircle}
              title="Panduan Membaca Statistik Eksekutif"
              subtitle="Cara membaca status, garis target, dan peringkat faskes"
              onPress={() => setModal("executive_guide")}
            />
            <MenuRow
              icon={BookOpen}
              title="Manual Book Pimpinan"
              subtitle="Dokumen panduan PDF GASS Dinas Kesehatan"
              onPress={() => setModal("manual")}
              isLast
            />
          </>
        )}
      </View>

      {/* Menu Umum */}
      <Text style={s.groupLabel}>BANTUAN & KEBIJAKAN</Text>
      <View style={s.card}>
        <MenuRow
          icon={HelpCircle}
          title="Aturan Penilaian & Periode Input"
          subtitle="Ambang batas Hijau/Kuning/Merah dan jadwal pelaporan"
          onPress={() => setModal("rules")}
        />
        <MenuRow
          icon={ShieldCheck}
          title="Kebijakan Privasi"
          subtitle="Pengelolaan data akun e-Gov/SIMPEG & draf perangkat"
          onPress={() => setModal("privacy")}
        />
        <MenuRow
          icon={Scale}
          title="Syarat & Ketentuan Penggunaan"
          subtitle="Ketentuan pelaporan dan verifikasi data kesehatan"
          onPress={() => setModal("terms")}
        />
        <MenuRow
          icon={Info}
          title="Tentang Aplikasi GASS"
          subtitle="Versi 1.0.0 · Dinas Kesehatan Kab. Konawe Selatan"
          onPress={() => setModal("about")}
          isLast
        />
      </View>

      {/* Keluar */}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={confirmLogout}
        style={({ pressed }) => [
          s.logout,
          (pressed || busy) && { opacity: 0.5 },
        ]}
      >
        <LogOut size={18} color={c.danger} />
        <Text style={{ color: c.danger, fontSize: 14, fontWeight: "700" }}>
          {busy ? "Mengakhiri sesi…" : "Keluar Akun"}
        </Text>
      </Pressable>

      {/* Modal Tunggal untuk PDF Viewer & Info */}
      <Modal
        visible={modal !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        statusBarTranslucent
        onRequestClose={() => setModal(null)}
      >
        <View style={s.modalPage}>
          <View
            style={[
              s.modalHeader,
              Platform.OS === "android"
                ? { paddingTop: Math.max(insets.top, 24) + 10 }
                : null,
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              onPress={() => setModal(null)}
              style={s.backBtn}
            >
              <ChevronLeft size={22} color={c.text} />
            </Pressable>
            <Text style={s.modalTitle} numberOfLines={1}>
              {modal ? modalTitle[modal] : ""}
            </Text>
            <View style={s.headerSpacer} />
          </View>

          <ScrollView
            contentContainerStyle={[
              s.modalBody,
              { paddingBottom: Math.max(insets.bottom, 20) + 16 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {modal === "manual" && (
              <View style={{ gap: 10 }}>
                <Text style={s.modalLead}>
                  Pilih dokumen PDF di bawah ini untuk membukanya di penampil PDF
                  perangkat Anda.
                </Text>

                {manualBooksQuery.isPending && <Loading />}

                {manualBooksQuery.isError && (
                  <View style={s.infoBox}>
                    <Text style={s.label}>Dokumen belum dapat dimuat</Text>
                    <Text style={s.modalText}>
                      {errorText(manualBooksQuery.error)}
                    </Text>
                  </View>
                )}

                {!manualBooksQuery.isPending &&
                  !manualBooksQuery.isError &&
                  (manualBooksQuery.data?.length ?? 0) === 0 && (
                    <View style={s.infoBox}>
                      <Text style={s.label}>Belum ada dokumen PDF</Text>
                      <Text style={s.modalText}>
                        Admin Dinkes belum mengunggah dokumen manual book untuk
                        peran Anda. Silakan unggah melalui menu Administrasi →
                        Manual Book di portal web.
                      </Text>
                    </View>
                  )}

                {(manualBooksQuery.data ?? []).map((item) => (
                  <View key={item.id} style={s.pdfCard}>
                    <View style={s.spread}>
                      <View style={s.iconBox}>
                        <FileText size={18} color={c.teal} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={s.label}>{item.title}</Text>
                        <Text style={s.detail}>
                          {item.fileName} · {formatSize(item.fileSize)}
                        </Text>
                      </View>
                    </View>
                    {item.description ? (
                      <Text style={s.modalText}>{item.description}</Text>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      disabled={openingId === item.id}
                      onPress={() => void openPdf(item)}
                      style={({ pressed }) => [
                        s.pdfBtn,
                        (pressed || openingId === item.id) && { opacity: 0.7 },
                      ]}
                    >
                      <ExternalLink size={15} color={c.white} />
                      <Text style={s.pdfBtnText}>
                        {openingId === item.id
                          ? "Membuka PDF..."
                          : "Buka PDF"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}

            {modal === "schedule" && (
              <View style={{ gap: 10 }}>
                <View style={s.infoBox}>
                  <Text style={s.label}>Status Periode Berjalan</Text>
                  <Text style={s.modalText}>
                    Bulan {months[period.month - 1]} {period.year} saat ini{" "}
                    <Text style={{ fontWeight: "700", color: c.text }}>
                      {currentMonthOpen ? "TERBUKA" : "DITUTUP"}
                    </Text>{" "}
                    untuk pengisian laporan oleh Operator Puskesmas.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>Tips Pengisian Tepat Waktu</Text>
                  <Text style={s.modalText}>
                    • Target tahunan diisi saat periode tahunan masih terbuka.
                    {"\n"}• Gunakan fitur Draf Lapangan jika sinyal di puskesmas
                    tidak stabil, lalu kirim setelah terhubung kembali.
                    {"\n"}• Jika periode sudah ditutup dan ada koreksi mendesak,
                    hubungi Admin Dinkes untuk membuka override periode.
                  </Text>
                </View>
              </View>
            )}

            {modal === "rules" && (
              <View style={{ gap: 10 }}>
                <View style={s.infoBox}>
                  <Text style={s.label}>Kategori Status Capaian</Text>
                  <Text style={s.modalText}>
                    • <Text style={{ fontWeight: "700", color: "#047857" }}>Hijau (Tercapai):</Text> Capaian memenuhi atau melampaui ambang batas target triwulan berjalan.
                    {"\n"}• <Text style={{ fontWeight: "700", color: "#B45309" }}>Kuning (Perlu Ditingkatkan):</Text> Capaian berada di rentang menengah sebelum batas hijau.
                    {"\n"}• <Text style={{ fontWeight: "700", color: c.danger }}>Merah (Perlu Perhatian):</Text> Capaian masih di bawah ambang batas minimal triwulan.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>Alur Verifikasi</Text>
                  <Text style={s.modalText}>
                    1. Operator Puskesmas menginput target & realisasi bulanan.
                    {"\n"}2. Status laporan berubah menjadi &ldquo;Menunggu&rdquo;.
                    {"\n"}3. Admin Seksi / Admin Bidang / Admin Dinkes memeriksa dan mengesahkan laporan menjadi &ldquo;Terverifikasi&rdquo;.
                    {"\n"}4. Hanya laporan terverifikasi yang dihitung pada Ringkasan Kinerja.
                  </Text>
                </View>
              </View>
            )}

            {modal === "executive_guide" && (
              <View style={{ gap: 10 }}>
                <View style={s.infoBox}>
                  <Text style={s.label}>1. Angka Utama & Garis Target</Text>
                  <Text style={s.modalText}>
                    Angka besar di paling atas menunjukkan rata-rata capaian kinerja seluruh indikator terverifikasi. Garis vertikal kecil pada batang progres menandakan batas minimal target tercapai.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>2. Sebaran Status Indikator</Text>
                  <Text style={s.modalText}>
                    Ketuk kotak Perhatian, Ditingkatkan, atau Tercapai untuk langsung menyaring daftar indikator di bawahnya.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>3. Faskes Perlu Pembinaan</Text>
                  <Text style={s.modalText}>
                    Menampilkan 5 puskesmas dengan rata-rata capaian terendah sehingga pimpinan dapat segera menentukan prioritas pembinaan.
                  </Text>
                </View>
              </View>
            )}

            {modal === "web_portal" && (
              <View style={{ gap: 10 }}>
                <View style={s.infoBox}>
                  <Text style={s.label}>Pengaturan Lanjutan di Portal Web</Text>
                  <Text style={s.modalText}>
                    Pengelolaan data master (Program, Kegiatan, Sub Kegiatan, Indikator, Threshold), sinkronisasi pegawai SIMPEG, pengaturan otoritas menu, serta unggah Manual Book PDF dilakukan melalui portal web Admin GASS.
                  </Text>
                </View>
              </View>
            )}

            {modal === "privacy" && (
              <View style={{ gap: 10 }}>
                <View style={s.infoBox}>
                  <Text style={s.label}>1. Autentikasi & Identitas</Text>
                  <Text style={s.modalText}>
                    Aplikasi GASS menggunakan kredensial resmi e-Gov / SIMPEG Pemerintah Kabupaten Konawe Selatan. Kata sandi tidak pernah disimpan di perangkat Anda.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>2. Penyimpanan Lokal & Sesi</Text>
                  <Text style={s.modalText}>
                    Token sesi dan draf laporan lapangan disimpan secara terenkripsi menggunakan SecureStore perangkat (maksimal 7 hari untuk draf) dan dihapus otomatis saat Anda keluar akun.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>3. Kerahasiaan Data</Text>
                  <Text style={s.modalText}>
                    Seluruh data capaian kinerja dan realisasi keuangan hanya dapat diakses sesuai hak peran dan penugasan instansi masing-masing pegawai.
                  </Text>
                </View>
              </View>
            )}

            {modal === "terms" && (
              <View style={{ gap: 10 }}>
                <View style={s.infoBox}>
                  <Text style={s.label}>1. Tanggung Jawab Pengguna</Text>
                  <Text style={s.modalText}>
                    Pengguna bertanggung jawab atas kebenaran data capaian kinerja dan realisasi keuangan yang diinput maupun disahkan menggunakan akun resminya.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>2. Jejak Audit (Audit Trail)</Text>
                  <Text style={s.modalText}>
                    Setiap pengiriman, perubahan, pengesahan, dan pembatalan verifikasi tercatat otomatis oleh sistem untuk keperluan akuntabilitas Dinas Kesehatan.
                  </Text>
                </View>
              </View>
            )}

            {modal === "about" && (
              <View style={{ gap: 10 }}>
                <View style={s.infoBox}>
                  <Text style={s.label}>GASS — Gerak Aksi Sehat Setara</Text>
                  <Text style={s.modalText}>
                    Versi Aplikasi: 1.0.0{"\n"}
                    Instansi: Dinas Kesehatan Kabupaten Konawe Selatan{"\n"}
                    Fungsi: Pemantauan kinerja indikator kesehatan (SPM, IKU, IKK, Program) dan serapan anggaran fasilitas kesehatan.
                  </Text>
                </View>
                <View style={s.infoBox}>
                  <Text style={s.label}>Bantuan & Kendala Akses</Text>
                  <Text style={s.modalText}>
                    Jika mengalami kendala akun, penugasan faskes/bidang, atau pembukaan periode laporan, silakan hubungi Admin GASS Dinas Kesehatan Kabupaten Konawe Selatan.
                  </Text>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: {
    padding: 14,
    paddingBottom: 28,
    gap: 12,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },
  headRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
    color: c.text,
    letterSpacing: -0.4,
  },
  detail: { fontSize: 12, lineHeight: 17, color: c.muted },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: c.mint,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#047857" },
  statusText: { fontSize: 11.5, fontWeight: "700", color: c.primary },

  groupLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.7,
    color: c.muted,
    marginTop: 4,
    marginLeft: 2,
  },
  card: {
    padding: 12,
    gap: 10,
    borderRadius: 14,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.border,
  },
  identity: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.mint,
  },
  initials: { fontSize: 18, fontWeight: "700", color: c.primary },
  name: { fontSize: 16, lineHeight: 22, fontWeight: "700", color: c.text },
  divider: { height: 1, backgroundColor: c.border },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: 13.5, lineHeight: 19, fontWeight: "600", color: c.text },

  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  menuDivider: {
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    paddingBottom: 12,
  },
  menuBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: c.mint,
  },
  menuBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: c.primary,
    fontVariant: ["tabular-nums"],
  },

  logout: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#F3D4D1",
    backgroundColor: c.white,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },

  modalPage: { flex: 1, backgroundColor: c.background },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: c.white,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  modalTitle: {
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
  headerSpacer: {
    width: 36,
    height: 36,
  },
  modalBody: { padding: 16, paddingBottom: 36, gap: 12 },
  modalLead: { fontSize: 13, lineHeight: 19, color: c.muted },
  modalText: { fontSize: 13, lineHeight: 20, color: c.text },
  infoBox: {
    backgroundColor: c.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    gap: 6,
  },
  spread: { flexDirection: "row", alignItems: "center", gap: 12 },
  pdfCard: {
    backgroundColor: c.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    gap: 10,
  },
  pdfBtn: {
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: c.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  pdfBtnText: { fontSize: 13, fontWeight: "700", color: c.white },
});
