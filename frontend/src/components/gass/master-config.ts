export interface Field {
  key: string;
  label: string;
  type?: "number" | "boolean" | "textarea" | "select" | "multi";
  required?: boolean;
  source?: string;
  options?: string[];
  default?: any;
  min?: number;
  max?: number;
  step?: number | "any";
  placeholder?: string;
}
export const masterConfig: Record<
  string,
  { title: string; description: string; name: string; fields: Field[] }
> = {
  satuan: {
    title: "Satuan",
    description: "Standarkan satuan pengukuran untuk seluruh indikator.",
    name: "namaSatuan",
    fields: [
      { key: "namaSatuan", label: "Nama satuan", required: true },
      { key: "simbol", label: "Simbol / singkatan" },
      { key: "keterangan", label: "Keterangan", type: "textarea" },
    ],
  },
  sumber_dana: {
    title: "Sumber dana",
    description: "Kelola daftar sumber dana dinamis untuk sub kegiatan.",
    name: "namaSumberDana",
    fields: [
      { key: "kodeSumberDana", label: "Kode sumber dana" },
      { key: "namaSumberDana", label: "Nama sumber dana", required: true },
      { key: "keterangan", label: "Keterangan", type: "textarea" },
    ],
  },
  program: {
    title: "Program",
    description:
      "Kelola program kerja tahunan dan akses keuangan fasilitas kesehatan.",
    name: "namaProgram",
    fields: [
      {
        key: "tahun",
        label: "Tahun anggaran",
        type: "number",
        default: new Date().getFullYear(),
        required: true,
      },
      { key: "kodeProgram", label: "Kode program", required: true },
      {
        key: "namaProgram",
        label: "Nama program",
        type: "textarea",
        required: true,
      },
      {
        key: "isAksesFaskes",
        label: "Izinkan input keuangan oleh faskes",
        type: "boolean",
        default: false,
      },
    ],
  },
  kegiatan: {
    title: "Kegiatan",
    description: "Rincian kegiatan pada setiap program kesehatan beserta bidang pengampu.",
    name: "namaKegiatan",
    fields: [
      {
        key: "programId",
        label: "Program",
        type: "select",
        source: "program",
        required: true,
      },
      {
        key: "bidangIds",
        label: "Bidang pengampu / penanggung jawab",
        type: "multi",
        source: "bidang",
        required: true,
      },
      { key: "kodeKegiatan", label: "Kode kegiatan", required: true },
      {
        key: "namaKegiatan",
        label: "Nama kegiatan",
        type: "textarea",
        required: true,
      },
    ],
  },
  sub_kegiatan: {
    title: "Sub kegiatan",
    description: "Unit operasional pelaksana kegiatan di bawah seksi teknis.",
    name: "namaSubKegiatan",
    fields: [
      {
        key: "kegiatanId",
        label: "Kegiatan",
        type: "select",
        source: "kegiatan",
        required: true,
      },
      { key: "kodeSubKegiatan", label: "Kode sub kegiatan", required: true },
      {
        key: "namaSubKegiatan",
        label: "Nama sub kegiatan",
        type: "textarea",
        required: true,
      },
      {
        key: "sumberDana",
        label: "Sumber dana (pilih satu atau lebih)",
        type: "multi",
        source: "sumber_dana",
      },
      {
        key: "seksiIds",
        label: "Seksi pelaksana (pilih satu atau lebih)",
        type: "multi",
        source: "seksi",
        required: true,
      },
    ],
  },
  indikator: {
    title: "Indikator",
    description:
      "Tolok ukur kinerja dan seksi teknis penanggung jawab. Penilaian mengikuti master threshold triwulan.",
    name: "namaIndikator",
    fields: [
      {
        key: "subKegiatanId",
        label: "Sub kegiatan",
        type: "select",
        source: "sub_kegiatan",
        required: true,
      },
      {
        key: "namaIndikator",
        label: "Nama indikator",
        type: "textarea",
        required: true,
      },
      {
        key: "satuanId",
        label: "Satuan",
        type: "select",
        source: "satuan",
        required: true,
      },
      {
        key: "kategoriIndikator",
        label: "Kategori",
        type: "select",
        options: ["IKK", "IKU", "SPM", "INDIKATOR_PROGRAM"],
        default: "SPM",
        required: true,
      },
      {
        key: "batasTanggalInput",
        label: "Batas tanggal input khusus (opsional, tgl 1–28 bulan berikutnya)",
        type: "number",
        min: 1,
        max: 28,
        step: 1,
        placeholder: "Kosongkan untuk ikut aturan global (mis. isi 10 untuk HIV)",
      },
      {
        key: "seksiIds",
        label: "Seksi penanggung jawab (pilih dari seksi sub kegiatan)",
        type: "multi",
        source: "seksi",
        required: true,
      },
    ],
  },
  kecamatan: {
    title: "Kecamatan",
    description: "Wilayah administratif fasilitas pelayanan kesehatan.",
    name: "namaKecamatan",
    fields: [
      { key: "kodeKecamatan", label: "Kode kecamatan", required: true },
      { key: "namaKecamatan", label: "Nama kecamatan", required: true },
    ],
  },
  faskes: {
    title: "Fasilitas kesehatan",
    description: "Kelola puskesmas, dinas induk, dan unit layanan pelapor kinerja.",
    name: "namaFaskes",
    fields: [
      { key: "namaFaskes", label: "Nama fasilitas kesehatan", required: true },
      {
        key: "jenisFaskes",
        label: "Jenis fasilitas",
        type: "select",
        options: [
          "PUSKESMAS",
          "KLINIK",
          "RUMAH_SAKIT",
          "LABORATORIUM",
          "DINAS_KESEHATAN",
        ],
        default: "PUSKESMAS",
        required: true,
      },
      {
        key: "kecamatanId",
        label: "Kecamatan",
        type: "select",
        source: "kecamatan",
        required: true,
      },
      { key: "alamat", label: "Alamat", type: "textarea" },
    ],
  },
  bidang: {
    title: "Bidang / penanggung jawab",
    description: "Bidang teknis pembina program dan indikator kesehatan.",
    name: "namaBidang",
    fields: [
      { key: "kodeBidang", label: "Kode bidang" },
      { key: "namaBidang", label: "Nama bidang", required: true },
      { key: "kepalaBidang", label: "Kepala bidang" },
    ],
  },
  seksi: {
    title: "Seksi / sub bagian",
    description: "Seksi teknis pelaksana sub kegiatan dan penanggung jawab indikator di bawah bidang.",
    name: "namaSeksi",
    fields: [
      {
        key: "bidangId",
        label: "Bidang pengampu",
        type: "select",
        source: "bidang",
        required: true,
      },
      { key: "kodeSeksi", label: "Kode seksi" },
      { key: "namaSeksi", label: "Nama seksi / sub bagian", required: true },
      { key: "kepalaSeksi", label: "Kepala seksi / penanggung jawab" },
    ],
  },
};
export const optionLabel = (r: any) =>
  r.namaProgram
    ? `${r.kodeProgram} · ${r.namaProgram} (${r.tahun})`
    : r.namaKegiatan
      ? `${r.kodeKegiatan} · ${r.namaKegiatan}`
      : r.namaSubKegiatan
        ? `${r.kodeSubKegiatan} · ${r.namaSubKegiatan}`
        : r.namaSeksi
          ? `${r.kodeSeksi ? `${r.kodeSeksi} · ` : ""}${r.namaSeksi}`
          : r.namaBidang ||
            r.namaSatuan ||
            r.namaSumberDana ||
            r.namaKecamatan ||
            r.namaFaskes ||
            r.name;
