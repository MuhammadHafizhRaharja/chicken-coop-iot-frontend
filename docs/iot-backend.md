# Backend IoT Smart Poultry: logika perangkat dan API

Dokumen ini menjelaskan cara kerja firmware ESP32-C3 (`firmware/smart_poultry/`) dan API yang dipakai website untuk membaca sensor dan mengendalikan kandang.

## Arsitektur

```text
Browser (admin.html)  --HTTP-->  ESP32-C3 (REST API, port 80)
                                   |- SHT30         (I2C)     suhu & kelembapan
                                   |- Relay CH1     (GPIO0)   lampu 220V
                                   |- Relay CH2     (GPIO1)   pompa celup 220V
                                   `- DFPlayer Mini (UART)    musik dari microSD
```

ESP32-C3 sekaligus menjadi backend. Tidak ada server atau database terpisah. Website memanggil API ESP langsung lewat jaringan WiFi yang sama.

Jembatan di sisi website ada di `src/iot-api.mjs`.

## Pin

| Pin | Ke | Fungsi |
| --- | --- | --- |
| GPIO0 | Relay IN1 | Lampu 220V (fitting E27) |
| GPIO1 | Relay IN2 | Pompa celup 220V |
| GPIO6 / GPIO7 | SHT30 SDA / SCL | I2C 100 kHz, alamat `0x44` |
| GPIO20 | TX DFPlayer | ESP menerima status DFPlayer |
| GPIO21 | RX DFPlayer (lewat 1k) | ESP mengirim perintah musik |

Relay aktif LOW. Saat boot, semua relay ditulis OFF sebelum pin dijadikan OUTPUT, jadi lampu dan pompa tidak menyala sendiri.

## Menyiapkan firmware

1. Salin `firmware/smart_poultry/secrets.example.h` menjadi `secrets.h` di folder yang sama, lalu isi SSID dan password WiFi kandang. File `secrets.h` ada di `.gitignore` dan tidak boleh di-commit.
2. Di Arduino IDE, pilih board `ESP32C3 Dev Module` dan set `Tools > USB CDC On Boot: Enabled`.
3. Upload `firmware/smart_poultry/smart_poultry.ino`. Tidak perlu library tambahan.
4. Isi microSD (FAT32) dengan `/mp3/0001.mp3` sampai `/mp3/0004.mp3`, berupa MP3 asli (bukan M4A/AAC yang hanya diberi akhiran `.mp3`).

## WiFi dan hotspot setup

1. Saat boot, ESP mencoba WiFi tersimpan. Jika belum ada, ESP memakai `WIFI_SSID` dan `WIFI_PASS` dari `secrets.h`.
2. **Gagal tersambung 30 detik** saat boot: ESP menyalakan hotspot `AP_SSID` (default `SmartPoultry-Setup`) dengan password `AP_PASS`.
3. **WiFi putus lebih dari 2 menit** saat berjalan: hotspot juga menyala.
4. Selama hotspot aktif:
   - Buka `http://192.168.4.1` dari HP yang tersambung ke hotspot. Halaman setup biasanya muncul otomatis (captive portal).
   - Pilih jaringan atau ketik SSID, isi password, lalu simpan. ESP menyimpan pilihan itu dan restart.
   - ESP tetap mencoba menyambung ulang ke WiFi lama setiap 30 detik. Kalau berhasil, hotspot mati sendiri.
5. Lampu, pompa, musik, sensor, dan jadwal tetap berjalan walaupun WiFi putus.
6. `POST /api/wifi/reset` menghapus WiFi tersimpan, mengembalikan ESP ke WiFi default dari `secrets.h`, lalu restart.

Setelah tersambung, ESP bisa diakses di `http://smartpoultry.local` (mDNS) atau lewat IP-nya. IP terlihat di Serial Monitor dan di `GET /api/status`.

## Logika perangkat

### Sensor SHT30
- Dibaca setiap 2 detik (single shot, high repeatability) dan dicek dengan CRC-8.
- Jika gagal dibaca atau CRC salah, `sensor.ok` menjadi `false` dan nilai terakhir tetap dikirim.
- SHT30 sudah dikalibrasi pabrik. Kalau dibandingkan dengan termometer lain selisihnya konsisten, tambahkan offset di `readSensor()`.

### Lampu (relay CH1)
- ON atau OFF manual lewat API.
- Jadwal opsional `onTime`–`offTime`, contohnya 17:00–22:00. Jadwal boleh melewati tengah malam, misalnya 18:00–06:00.

### Pompa (relay CH2)
- Setiap kali dinyalakan, pompa **mati otomatis** setelah `seconds` detik. Jika `seconds` tidak diisi, dipakai `pump.maxS` (default 60 detik).
- Batas keras sekali jalan adalah 600 detik, untuk mencegah pompa celup menyala kering terlalu lama.
- Pompa sengaja **tidak** punya jadwal otomatis. Isi ulang air ditangani pelampung toren yang mekanis.

### Musik (DFPlayer)
- `track` 1–4 memutar `/mp3/000N.mp3`.
- Lagu diulang terus selama musik ON. Musik berhenti hanya lewat perintah OFF atau jadwal.
- Volume web 0–100 dipetakan ke 0–30 DFPlayer. Default 100 (volume penuh).
- Lagu dan volume terakhir disimpan, jadi tetap sama setelah ESP restart.
- Jadwal opsional, contohnya 06:00–09:00.

### Jadwal
- Waktu diambil dari NTP (WIB, UTC+7) setelah WiFi tersambung. Jika jam belum tersedia (`time: null`), jadwal tidak berjalan.
- Jadwal hanya bertindak **saat jendela waktu berubah** (masuk atau keluar jendela). Perintah manual di tengah jendela tetap dihormati sampai pergantian jendela berikutnya.
- Setelah jadwal diubah lewat API, status jendela saat itu langsung diterapkan.
- Jadwal disimpan di flash (Preferences) dan bertahan setelah restart.

### Keamanan saat boot
Semua relay mulai dalam keadaan OFF dan musik berhenti. Lagu, volume, `pump.maxS`, dan jadwal dibaca dari flash.

## API

- Base URL: `http://smartpoultry.local` atau `http://<IP-ESP>`.
- Semua respons berupa JSON. Setiap perintah yang berhasil mengembalikan objek status lengkap, sama seperti `GET /api/status`.
- Body `POST` memakai `application/x-www-form-urlencoded`, misalnya `on=1&seconds=30`. Dengan format ini browser tidak mengirim preflight CORS. Parameter lewat query string juga diterima.
- Nilai boolean boleh `1`/`0`, `true`/`false`, atau `on`/`off`.
- Error dikirim dengan status 400 dan body `{"error": "pesan"}`.

### `GET /api/status`

```json
{
  "device": "smart-poultry",
  "fw": "1.0.0",
  "uptimeS": 1234,
  "time": "18:05",
  "sensor": { "ok": true, "temperatureC": 25.6, "humidityPercent": 60.7 },
  "lamp": { "on": true },
  "pump": { "on": false, "remainingS": 0, "maxS": 60 },
  "music": { "on": true, "track": 2, "volume": 100, "tracks": 4, "ready": true },
  "schedule": {
    "lamp": { "enabled": true, "on": "17:00", "off": "22:00" },
    "music": { "enabled": false, "on": "06:00", "off": "09:00" }
  },
  "wifi": { "mode": "sta", "ssid": "PKMayam", "ip": "192.168.1.20", "rssi": -58 }
}
```

`wifi.mode` bernilai `sta` (tersambung normal), `ap` (hanya hotspot setup), atau `sta+ap` (hotspot aktif sambil mencoba sambung ulang).

### Perintah

| Method & path | Parameter | Keterangan |
| --- | --- | --- |
| `POST /api/lamp` | `on` | Lampu ON/OFF |
| `POST /api/pump` | `on`, `seconds` (opsional, 1–600) | Pompa ON dengan timer, atau OFF |
| `POST /api/pump/config` | `maxS` (1–600) | Lama default pompa sekali jalan |
| `POST /api/music` | `on`, `track` (1–4), `volume` (0–100); semua opsional | Bisa digabung, misalnya `track=3&on=1` |
| `POST /api/schedule` | `target` (`lamp`/`music`), `enabled`, `on` (HH:MM), `off` (HH:MM) | Atur jadwal |
| `POST /api/all-off` | – | Lampu, pompa, dan musik OFF |
| `POST /api/wifi/reset` | – | Hapus WiFi tersimpan lalu restart |

Contoh dengan `curl`:

```bash
curl http://smartpoultry.local/api/status
curl -X POST -d "on=1" http://smartpoultry.local/api/lamp
curl -X POST -d "on=1&seconds=30" http://smartpoultry.local/api/pump
curl -X POST -d "track=2&volume=80&on=1" http://smartpoultry.local/api/music
curl -X POST -d "target=lamp&enabled=1&on=17:00&off=22:00" http://smartpoultry.local/api/schedule
```

## Jembatan website (`src/iot-api.mjs`)

- `createIotClient({ baseUrl })` menyediakan `getStatus`, `setLamp`, `setPump`, `setMusic`, `setSchedule`, dan `allOff`.
- `applyDeviceStatus(state, status)` memetakan status perangkat ke state panel admin. Pemetaannya: suhu dan kelembapan ke telemetri, lalu lampu, pompa, dan musik ke `actuators`.
- Panel admin menyimpan alamat perangkat di `localStorage` (kunci `smartPoultry.deviceUrl`). Alamat diatur di halaman **Kontrol**. Jika alamat kosong, panel tetap berjalan dalam mode simulasi seperti sebelumnya.
- Jika alamat terisi, panel membaca `/api/status` setiap 5 detik. Setiap tombol lampu, pompa, musik, lagu, dan volume mengirim perintah ke ESP.

## Batasan yang perlu diketahui

- **Satu jaringan.** Browser harus berada di WiFi yang sama dengan ESP. Untuk akses dari luar kandang, perlu relay cloud (misalnya MQTT atau Firebase), dan itu belum dibuat.
- **HTTP, bukan HTTPS.** Jika website dibuka lewat HTTPS (GitHub Pages, Vercel, dan sejenisnya), browser memblokir panggilan ke `http://` ESP (mixed content). Buka website lewat `http://` lokal (lihat README) selama demo.
- **Tanpa autentikasi.** Siapa pun di jaringan yang sama bisa memanggil API. Pakai WiFi kandang yang berpassword.
- **Pelampung toren mekanis** tidak terbaca ESP, jadi status air dan pakan tidak ada di API.
