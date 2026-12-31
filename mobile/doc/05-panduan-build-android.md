# Panduan Resmi Build & Update Android (EAS Build)

Dokumen ini adalah panduan resmi untuk membangun file **`.apk`** (instalasi langsung) dan **`.aab`** (unggah ke Google Play Console) aplikasi **GASS Mobile** menggunakan **EAS Build (Expo Application Services)**.

---

## 1. Persiapan Sebelum Build

Pastikan langkah berikut sudah dicek di folder `mobile/`:

1. **Pastikan URL API Produksi Aktif**
   Buka file `mobile/.env` dan pastikan mengarah ke server produksi (wajib `https://`):
   ```env
   EXPO_PUBLIC_API_URL=https://server-gass.konaweselatankab.go.id/api
   ```

2. **Pastikan Kode Bersih (Typecheck & Lint)**
   ```bash
   cd /Users/simplephi/Documents/riswan/gass/mobile
   npm run typecheck
   npm run lint
   ```

3. **Perbarui Versi Aplikasi (Jika Merilis Update)**
   - Buka `mobile/app.json` dan naikkan nilai `"version"` (misalnya `"1.0.0"` → `"1.0.1"` atau `"1.1.0"`).
   - Untuk **`versionCode`** pada build Play Store (`production`), `eas.json` sudah mengaktifkan `"autoIncrement": true`, sehingga `versionCode` otomatis bertambah setiap build produksi.

---

## 2. Login & Tautkan Akun Expo (Sekali Saja)

1. Daftar akun gratis di [expo.dev](https://expo.dev) jika belum punya.
2. Login melalui terminal:
   ```bash
   cd /Users/simplephi/Documents/riswan/gass/mobile
   npx eas-cli@latest login
   ```
3. Cek status login:
   ```bash
   npx eas-cli@latest whoami
   ```
4. Jika proyek belum pernah ditautkan ke akun Expo tersebut, jalankan sekali:
   ```bash
   npx eas-cli@latest init
   ```

---

## 3. Build APK (Siap Pakai / Instalasi Langsung)

Profil `preview` di `mobile/eas.json` sudah dikonfigurasi untuk menghasilkan **APK**:

```bash
cd /Users/simplephi/Documents/riswan/gass/mobile
npx eas-cli@latest build --platform android --profile preview
```

- Saat pertama kali build, jika EAS menanyakan *"Generate a new Android Keystore?"*, pilih **Yes** (EAS akan menyimpan *keystore* secara aman di server Expo).
- Setelah build selesai, terminal akan menampilkan tautan unduhan `.apk` (bisa juga diunduh dari dashboard `expo.dev`), lalu simpan ke Desktop:
  ```bash
  curl -L "<URL_HASIL_BUILD_APK>" -o ~/Desktop/GASS-Mobile.apk
  ```

---

## 4. Build AAB (Siap Upload ke Google Play Console)

Profil `production` di `mobile/eas.json` sudah dikonfigurasi untuk menghasilkan **AAB** dengan `autoIncrement: true`:

```bash
cd /Users/simplephi/Documents/riswan/gass/mobile
npx eas-cli@latest build --platform android --profile production
```

- Setelah selesai, unduh file `.aab` dari tautan yang diberikan terminal atau dari dashboard `expo.dev`, lalu simpan ke Desktop:
  ```bash
  curl -L "<URL_HASIL_BUILD_AAB>" -o ~/Desktop/GASS-Mobile.aab
  ```
- Unggah file `GASS-Mobile.aab` tersebut ke **Google Play Console** (Testing Internal / Produksi).

---

## 5. Catatan Penting Keystore & Update

- **Tip Hemat Waktu (Cukup Build `.aab` 1 Kali):** Jika sudah punya `.aab` dari profil `production` dan butuh `.apk` untuk dibagikan langsung, Anda bisa mengekstrak `.apk` dari `.aab` menggunakan `bundletool` tanpa perlu menjalankan `eas build` dua kali:
  ```bash
  bundletool build-apks --bundle=~/Desktop/GASS-Mobile.aab --output=/tmp/gass.apks --mode=universal
  unzip -p /tmp/gass.apks universal.apk > ~/Desktop/GASS-Mobile.apk
  ```
- **Arsitektur CPU:** `mobile/android/gradle.properties` sudah disetel ke `armeabi-v7a,arm64-v8a` (khusus perangkat Android fisik & emulator ARM64) agar kompilasi C++ lebih cepat.

- **Jangan menghapus atau me-reset Android Keystore** di akun Expo setelah aplikasi diunggah ke Google Play Console, karena Google Play mewajibkan setiap update ditandatangani dengan kunci yang sama.
- Anda bisa mengunduh cadangan (*backup*) keystore dari EAS kapan saja untuk arsip instansi:
  ```bash
  npx eas-cli@latest credentials --platform android
  ```

---

## 6. Ringkasan Cepat Saat Ada Update Aplikasi

1. Edit kode di `mobile/` dan uji di emulator (`npm start`).
2. Naikkan `"version"` di `mobile/app.json` (contoh: `1.0.1`).
3. Jalankan `npm run typecheck && npm run lint`.
4. Jalankan build:
   - APK: `npx eas-cli@latest build --platform android --profile preview`
   - AAB: `npx eas-cli@latest build --platform android --profile production`
5. Unduh hasil build ke `~/Desktop/` dan unggah `.aab` ke Google Play Console.

---

## 7. Update Cepat Tanpa Build Ulang (EAS Update / OTA)

Mulai `versionCode 6`, aplikasi sudah mendukung **EAS Update** (`expo-updates`). Untuk pembaruan UI, teks, atau logika di `src/` (tanpa menambah library native baru):

```bash
cd /Users/simplephi/Documents/riswan/gass/mobile
npm run typecheck && npm run lint
npx eas-cli@latest update --channel production --message "Perbaikan tampilan atau bug"
```

Pembaruan otomatis terunduh saat aplikasi dibuka pengguna (~1 menit), tanpa perlu build `.aab` dan tanpa menunggu review Google Play Store.
