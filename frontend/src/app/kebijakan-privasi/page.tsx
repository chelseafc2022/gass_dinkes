import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Kebijakan Privasi — GASS KONSEL",
  description:
    "Kebijakan Privasi resmi aplikasi GASS KONSEL (Gerak Aksi Sehat Setara), Dinas Kesehatan Kabupaten Konawe Selatan.",
};

export default function KebijakanPrivasiPage() {
  return (
    <main className="min-h-screen bg-[#F4FBF8] text-[#134E4A] py-10 px-4 sm:px-6">
      <div className="mx-auto max-w-3xl rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-10 shadow-sm space-y-6">
        <header className="border-b border-[#E2E8F0] pb-6 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
            Dinas Kesehatan Kabupaten Konawe Selatan
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#064E3B]">
            Kebijakan Privasi — GASS KONSEL
          </h1>
          <p className="text-sm text-[#64748B]">
            Aplikasi: <strong>GASS KONSEL</strong> (Gerak Aksi Sehat Setara) ·
            Package ID: <code className="font-mono">id.go.konselkab.gass</code>{" "}
            · Pembaruan terakhir: 5 Desember 2026
          </p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-[#064E3B]">1. Pendahuluan</h2>
          <p>
            Kebijakan Privasi ini menjelaskan bagaimana aplikasi{" "}
            <strong>GASS KONSEL</strong> yang dikelola oleh{" "}
            <strong>Dinas Kesehatan Kabupaten Konawe Selatan</strong>{" "}
            mengumpulkan, menggunakan, menyimpan, dan melindungi informasi
            pengguna pada layanan web maupun aplikasi mobile Android.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-[#064E3B]">
            2. Data yang Dikumpulkan dan Digunakan
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Identitas Pegawai &amp; Autentikasi:</strong> Nama
              lengkap, NIP, jabatan, serta penugasan unit kerja
              (Puskesmas/Bidang/Seksi) yang diverifikasi melalui layanan resmi{" "}
              e-Gov / SIMPEG Pemerintah Kabupaten Konawe Selatan. Aplikasi tidak
              pernah menyimpan kata sandi pengguna di perangkat.
            </li>
            <li>
              <strong>Data Pelaporan Kinerja &amp; Keuangan:</strong> Angka
              target, realisasi bulanan indikator kesehatan (SPM, IKU, IKK,
              Program), serta realisasi anggaran yang diinput atau diverifikasi
              oleh pegawai berwenang.
            </li>
            <li>
              <strong>Penyimpanan Lokal Perangkat:</strong> Token sesi dan draf
              laporan lapangan (maksimal 7 hari) disimpan secara terenkripsi di
              perangkat menggunakan penyimpanan aman sistem (
              <code className="font-mono">SecureStore</code>) dan dihapus
              otomatis saat pengguna keluar akun.
            </li>
            <li>
              <strong>Catatan Aktivitas (Audit Trail):</strong> Waktu pengiriman,
              perubahan, dan verifikasi laporan dicatat oleh server untuk
              keperluan akuntabilitas pemerintahan.
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-[#064E3B]">
            3. Pembagian Data kepada Pihak Lain
          </h2>
          <p>
            GASS KONSEL <strong>tidak menjual, menyewakan, atau membagikan</strong>{" "}
            data pengguna kepada pihak ketiga komersial, pengiklan, maupun
            layanan analitik iklan. Data hanya digunakan di lingkungan internal{" "}
            <strong>Dinas Kesehatan Kabupaten Konawe Selatan</strong> dan
            fasilitas kesehatan terkait sesuai hak akses peran masing-masing.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-[#064E3B]">
            4. Keamanan dan Retensi Data
          </h2>
          <p>
            Seluruh pertukaran data antara aplikasi mobile dan server dilindungi
            dengan enkripsi HTTPS/TLS. Akses data dibatasi berdasarkan peran
            (RBAC) dan penugasan unit kerja. Apabila seorang pejabat dimutasi
            atau dinonaktifkan, akses akun ke sistem GASS dicabut dan sesi
            aktifnya dihentikan.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-[#064E3B]">
            5. Privasi Anak-Anak
          </h2>
          <p>
            Aplikasi GASS KONSEL ditujukan khusus untuk pegawai dan aparatur
            Dinas Kesehatan serta Puskesmas, dan tidak ditujukan untuk anak di
            bawah usia 13 tahun.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-[#064E3B]">
            6. Permintaan Koreksi, Penonaktifan Akun, dan Kontak
          </h2>
          <p>
            Pengguna dapat mengajukan pembaruan data kepegawaian, penonaktifan
            akses, atau pertanyaan terkait privasi melalui Admin GASS pada{" "}
            <strong>Dinas Kesehatan Kabupaten Konawe Selatan</strong>, Kompleks
            Perkantoran Pemda Konawe Selatan, Andoolo.
          </p>
        </section>

        <footer className="border-t border-[#E2E8F0] pt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
          <span>
            © {new Date().getFullYear()} Dinas Kesehatan Kabupaten Konawe
            Selatan
          </span>
          <Link
            href="/"
            className="font-semibold text-[#0F766E] hover:underline"
          >
            Kembali ke Beranda GASS
          </Link>
        </footer>
      </div>
    </main>
  );
}
