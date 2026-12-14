# AmanahMed — Aplikasi Rekam Medis Poskestren Privacy-First

Purwarupa sistem rekam medis Pos Kesehatan Pesantren (Poskestren) berbasis arsitektur **Privacy by Design**, enkripsi **End-to-End (E2EE)**, kontrol akses **RBAC** ketat, dan prinsip **Digital Amanah** (Tugas Besar Mata Kuliah ICT dan Islam — Topik D).

---

## Tautan Proyek

- **Aplikasi Live (Vercel):** https://amanahmed-privacy-first-l7uv.vercel.app
- **API Backend:** https://amanahmed-privacy-first.vercel.app
- **Video Demonstrasi (YouTube):** https://youtu.be/-pqBXxZY--g

## Fitur Utama & Korelasi Etika Islam

- **Hybrid E2EE (RSA-OAEP 2048-bit + AES-256-GCM):** Enkripsi dilakukan penuh di browser melalui Web Crypto API sehingga server bersifat _zero-knowledge_ (implementasi _Al-Amanah_, QS. An-Nisa: 58).
- **Strict RBAC & Invite-Code Provisioning:** Aktivasi akun Santri dan Tenaga Medis wajib menggunakan Kode Aktivasi terverifikasi Admin (_Tabayyun_, QS. Al-Hujurat: 6), sementara akses Admin ke data klinis diblokir otomatis (`HTTP 403 Forbidden`) dan dicatat ke `audit_logs` (larangan _tajassus_, QS. Al-Hujurat: 12).
- **Dasbor Kedaulatan Data Santri:** Pengelolaan izin dokter berbatas waktu (1/24/72 jam) dengan pemisahan tab Aktif vs Riwayat Kadaluarsa/Dicabut, _Audit Log_ transparan, Hak Ekspor JSON terdekripsi, dan Hak Hapus Permanen (_Cryptographic Erasure_) untuk menegakkan _Hifz al-Nafs_ dan _Hifz al-Irdh_.
- **Pemulihan Sandi Zero-Knowledge & Keamanan Sesi:** Reset kata sandi mandiri menggunakan _Recovery Key_ 16 karakter tanpa kehilangan data medis lama, sinkronisasi otomatis antarperan, serta _Idle Auto-Lock_ 10 menit.

## Arsitektur & Dependensi

- **Frontend:** React (Vite), Tailwind CSS, Web Crypto API
- **Backend:** Node.js v22+, Express.js, Helmet, JWT, bcryptjs, pg
- **Database:** PostgreSQL 16+ (lokal atau Neon PostgreSQL)

## Cara Instalasi Lokal

1. **Clone repositori:**

   ```bash
   git clone https://github.com/SalmanMuhammadRidwan/amanahmed-privacy-first.git
   cd amanahmed-privacy-first
   ```

2. **Konfigurasi Backend & Database:**

   ```bash
   cd backend
   cp .env.example .env
   # Isi DATABASE_URL dan JWT_SECRET pada file .env
   npm install
   node init-db.js
   npm start
   ```

3. **Jalankan Frontend (buka terminal baru):**

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

4. **Jalankan Pengujian Benchmark Kriptografi (100 Dataset Sintetis):**

   ```bash
   node qa/benchmark_and_rbac_test.mjs
   ```

## Ringkasan Dokumentasi REST API

| Method   | Endpoint                          | Peran         | Deskripsi                                             |
| :------- | :-------------------------------- | :------------ | :---------------------------------------------------- |
| `GET`    | `/api/v1/auth/setup-status`       | Publik        | Mengecek apakah akun Admin utama sudah diinisialisasi |
| `POST`   | `/api/v1/auth/setup-admin`        | Publik (1x)   | Membuat akun Admin pertama beserta kunci E2EE         |
| `POST`   | `/api/v1/auth/register`           | Publik (Kode) | Aktivasi akun Santri/Medis memakai Kode Aktivasi      |
| `POST`   | `/api/v1/auth/login`              | Semua         | Login dan mengambil blob kunci privat terenkripsi     |
| `POST`   | `/api/v1/auth/setup-recovery`     | Semua         | Membuat/memperbarui cadangan Kunci Pemulihan          |
| `POST`   | `/api/v1/auth/recovery-bundle`    | Publik        | Memverifikasi Kunci Pemulihan tahap 1                 |
| `POST`   | `/api/v1/auth/reset-password`     | Publik        | Menyimpan sandi baru & kunci privat terbungkus ulang  |
| `GET`    | `/api/v1/users/directory`         | Semua         | Direktori pengguna, username, & public key            |
| `POST`   | `/api/v1/admin/invitations`       | ADMIN         | Menerbitkan Kode Aktivasi Santri/Medis                |
| `GET`    | `/api/v1/admin/stats`             | ADMIN         | Statistik agregat anonim                              |
| `POST`   | `/api/v1/records`                 | MEDIS         | Menyimpan rekam medis terenkripsi (_ciphertext_)      |
| `GET`    | `/api/v1/records/me`              | SANTRI        | Mengambil rekam medis milik sendiri                   |
| `GET`    | `/api/v1/records/shared-with-me`  | MEDIS         | Daftar rekam medis pasien dengan izin aktif           |
| `GET`    | `/api/v1/records/patient/:id`     | MEDIS         | Akses spesifik pasien (membalas `403` bagi ADMIN)     |
| `POST`   | `/api/v1/consents`                | SANTRI        | Memberikan izin akses berbatas waktu ke Dokter        |
| `PATCH`  | `/api/v1/consents/:id/revoke`     | SANTRI        | Mencabut izin akses dokter seketika                   |
| `GET`    | `/api/v1/sovereignty/audit-logs`  | SANTRI        | Menampilkan riwayat akses & percobaan diblokir        |
| `GET`    | `/api/v1/sovereignty/export`      | SANTRI        | Mengunduh bundel data untuk ekspor lokal              |
| `DELETE` | `/api/v1/sovereignty/records/:id` | SANTRI        | Hapus permanen data & seluruh izin terkait            |

## Deklarasi Transparansi Penggunaan AI (AI Transparency Declaration)

Proyek ini memanfaatkan asisten AI generatif untuk membantu penyusunan kerangka awal kode (_boilerplate_), struktur dokumentasi, dan penyuntingan bahasa laporan. Seluruh implementasi lokal, pengujian skenario keamanan, eksekusi benchmark latensi, serta validasi rujukan syariah dilakukan dan diverifikasi secara mandiri oleh tim.
