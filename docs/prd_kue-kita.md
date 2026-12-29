# Product Requirements Document (PRD)
## Nama Produk: **BakeAgent OS** *(Tentative)*
### Sub-judul: *Agentic Bakery Operations & Custom 3D Order Platform*
### Kompetisi: **Tech League 2026 — Cabang Software Development (GDG on Campus IPB University)**
### Tema: *"Agentic Era: Human-AI Collaboration in the Digital Economy"*
### Deadline Submission Preliminary: **6 Januari 2027 (23.59 WIB)**

---

## 1. Evaluasi Tech Stack yang Dipilih
| Layer | Teknologi | Alasan Strategis untuk Lomba |
| :--- | :--- | :--- |
| **Backend (BE)** | **Laravel** (PHP 8.2+ / REST API) | Struktur MVC/Service rapi, fitur *Queue/Job* bawaan untuk proses agen & *webhook* WA, manajemen transaksi DB aman (`DB::transaction`), dan mudah dijelaskan saat sesi tanya jawab juri. |
| **Frontend (FE)** | **React** (Node.js tooling: Vite + Tailwind CSS + **Three.js**) | Sangat responsif untuk menampilkan *Agent Trace* secara *real-time*, *Approval Gate* yang interaktif, serta *modular 3D cake viewer* yang ringan dan deterministik. |
| **Database (DB)** | **PostgreSQL** | Unggul dalam integritas relasional (stok/PO/pesanan) dan memiliki dukungan `JSONB` untuk menyimpan `custom_spec_json` (kue 3D), argumen *tool calling*, serta *audit log* keputusan agen. |
| **AI & Agent Layer** | LLM API (Gemini / OpenAI) + **Function/Tool Calling Engine** di Laravel | Tidak perlu melatih model dari nol (diizinkan oleh guidebook). Seluruh logika *reasoning*, *task decomposition*, dan *tool execution* terkontrol di *backend* Laravel. |
| **Channel Adapter** | **Webhook WhatsApp** (mis. Fonnte — Tahap 2) | Menghubungkan *agent engine* yang sama ke dua peran (*Owner* & *Pembeli*) melalui WhatsApp tanpa mengubah logika inti sistem. |

---

## 2. Latar Belakang Masalah & Target Pengguna (POV)

### 2.1. Masalah 1 — Sisi Toko/Owner (Dilema Stok & *Shelf-Life*)
* **Masalah Nyata:** Roti dan kue memiliki masa simpan (*shelf-life*) pendek. Jika produksi terlalu sedikit, pelanggan dengan pesanan besar kecewa (*lost sales*). Jika produksi terlalu banyak, roti tidak laku dan basi, membuang bahan baku, waktu, tenaga, dan margin.
* **Keterbatasan Solusi Eksisting:** Pencatatan manual atau *POS* biasa hanya merekam masa lalu (reaktif), tidak memprediksi kebutuhan produksi besok sekaligus menghubungkannya ke ketersediaan bahan baku dan *draft* belanja.

### 2.2. Masalah 2 — Sisi Pembeli (Friksi Pesanan Kue *Custom*)
* **Masalah Nyata:** Pemesanan kue ulang tahun/*custom* lewat *chat* (teks + gambar referensi acak) sering berujung salah tafsir ukuran, *tier*, warna, *topping*, dan *budget*. Hal ini memicu revisi berulang yang menguras waktu pembeli dan toko.
* **Keterbatasan Solusi Eksisting:** Form pemesanan biasa terlalu kaku, sedangkan *text-to-3D* generatif penuh terlalu berat, lambat, dan hasilnya belum tentu bisa diproduksi oleh dapur (*unmanufacturable*).

### 2.3. Target Pengguna Utama
1. **Owner / Admin Toko Roti (UMKM Bakery):** Membutuhkan kendali produksi, stok bahan baku, *restock*, dan persetujuan pesanan *custom*.
2. **Pembeli (End-Customer):** Membutuhkan kemudahan memesan kue *custom* yang visualnya pasti, estimasi harga transparan, dan cepat.

---

## 3. Kesesuaian dengan 4 Pilar Wajib Tema *Agentic AI* (Guidebook Hal. 7)

Sistem ini dirancang **secara ketat** memenuhi kriteria wajib Tech League 2026:

1. **Bukan Sekadar Chatbot (Beyond Text Generation):**
   Sistem tidak hanya membalas teks, tetapi memicu komputasi *forecasting*, membuat *draft* jadwal produksi/PO, mengunci *draft* spesifikasi 3D, dan mengubah status database.
2. **Kemampuan Eksekusi Aksi (*Tool Calling / Action Execution*):**
   Agen memanggil *tool* terprogram di backend Laravel untuk membaca stok, menghitung rekomendasi produksi, mengecek kapasitas oven, mencatat *draft* belanja bahan baku, dan mengirim tautan *viewer* 3D melalui *webhook*.
3. **Perencanaan & Siklus Otonomi (*Reasoning & Task Decomposition*):**
   Saat menerima instruksi tingkat tinggi (misalnya *"Siapkan rencana produksi besok"* atau *"Saya mau kue ulang tahun 2 tingkat tema pastel budget 350 ribu"*), agen memecahnya menjadi beberapa *sub-tasks* berurutan (cek stok -> cek *shelf-life* -> hitung kapasitas oven -> kalkulasi HPP/harga -> buat *draft*).
4. **Kendali Manusia (*Human-in-the-Loop / Approval Gate*):**
   Semua aksi yang bersifat kritis atau mengubah data permanen **WAJIB berhenti pada status `PENDING_APPROVAL`**. Owner/Admin bertindak sebagai validator akhir (menekan *Approve* atau *Reject* dengan *audit log*) sebelum *work order* dikunci, stok dikurangi permanen, atau PO dikirim.

---

## 4. Fitur Utama & Alur Kerja (MVP Terfokus)

### Modul A: Web Dashboard Owner (*Command Center & Approval Gate*)
* **Ringkasan Operasional:** Status stok bahan baku (termasuk indikator *low stock* dan *near expiry*), pesanan hari ini, dan slot kapasitas oven.
* **Production & Stock Recommendation:** Agen menyajikan rekomendasi jumlah produksi roti besok beserta alasan (*reasoning trace*) berdasarkan data penjualan historis & stok bahan.
* **Human-in-the-Loop Approval Queue:** Daftar *draft* aksi yang diajukan agen (contoh: *Draft PO Bahan Baku*, *Draft Pencatatan Belanja dari WA*, *Draft Jadwal Produksi*, *Konfirmasi Pesanan Kue Custom*). Menampilkan:
  * Nama *tool* yang dipanggil & argumen `JSON`.
  * Alasan/pertimbangan agen (*reasoning*).
  * Tombol **Approve** (eksekusi permanen ke DB) dan **Reject** (batal + catatan alasan).
* **Agent Execution Trace Viewer:** Panel transparan yang menampilkan urutan langkah berpikir agen dan hasil *tool call* untuk membuktikan otonomi sistem kepada juri saat *live demo*.

### Modul B: Interactive 3D Cake Customizer (**Three.js**)
* **Modular Parametric 3D Builder:** Pembeli dapat mengatur spesifikasi kue secara ringan dan deterministik di browser:
  * Jumlah *tier* (1–3 tingkat) & diameter.
  * Warna & tekstur *icing/frosting*.
  * Pilihan *topping* modular (buah, *macaron*, pita, lilin, *sprinkles*).
  * Teks *cake topper* kustom.
* **Output Kontrak Data (`custom_spec_json`):** Setiap perubahan di Three.js langsung memperbarui *spec JSON*, memicu estimasi harga, dan memeriksa kesesuaian *budget* serta *lead time*.
* **Auto-Prompt to 3D Preset:** Pembeli dapat mengetik deskripsi singkat (atau melalui WA), lalu agen menerjemahkannya menjadi kombinasi `custom_spec_json` awal yang langsung me-*render* model 3D di Three.js agar pembeli tinggal menyesuaikan sisanya.

### Modul C: Dual-Role WhatsApp Agent Adapter *(Tahap 2)*
Menggunakan endpoint backend yang sama dengan web, dibedakan berdasarkan nomor telepon:
* **Role Owner:**
  * Meminta ringkasan penjualan & stok hari ini.
  * Melapor belanja secara natural: *"Saya habis belanja tepung terigu 10 kg seharga 130.000, catat ya."* -> Agen mengekstrak entitas -> membuat *draft* di `approval_queue` -> membalas konfirmasi bahwa data menunggu *approve* owner di dashboard (atau konfirmasi cepat).
* **Role Pembeli:**
  * Asisten belanja (tanya menu, ketersediaan stok, jam operasional).
  * Memulai pesanan kue *custom* lewat deskripsi teks di WA -> agen meng-generate *draft* `custom_spec_json` -> mengirim tautan unik (`/custom/:draftId`) menuju *viewer* Three.js.

---

## 5. Daftar *Tool Calling* Agen (Backend Laravel)

| Nama Tool | Tipe Aksi | Deskripsi | Perlu Approval Gate? |
| :--- | :--- | :--- | :--- |
| `get_inventory_status` | Read | Mengambil daftar stok bahan baku, *minimum stock*, dan tanggal kedaluwarsa (*shelf-life*). | Tidak (otomatis) |
| `get_sales_summary` | Read | Mengambil ringkasan penjualan harian/mingguan dan produk terlaris. | Tidak (otomatis) |
| `forecast_production_plan` | Compute | Menghitung rekomendasi jumlah produksi roti besok berdasarkan historis penjualan (data sintetis) dan ketersediaan bahan baku. | Tidak (hasil berupa *draft*) |
| `check_oven_capacity` | Read | Mengecek slot waktu produksi/oven untuk tanggal pengambilan kue *custom*. | Tidak (otomatis) |
| `estimate_custom_cake_price` | Compute | Menghitung estimasi harga & HPP dari `custom_spec_json`. | Tidak (otomatis) |
| `create_custom_cake_draft` | Write (Draft) | Menyimpan `custom_spec_json` hasil terjemahan *prompt* ke database dan menghasilkan URL `/custom/:draftId`. | Tidak (status `DRAFT`) |
| `propose_purchase_record` | Write (Critical) | Mengajukan pencatatan belanja bahan baku baru dari input Owner. | **YA (`PENDING_APPROVAL`)** |
| `propose_production_schedule` | Write (Critical) | Mengajukan penguncian jadwal produksi & pengurangan bahan baku. | **YA (`PENDING_APPROVAL`)** |
| `submit_custom_order_for_review` | Write (Critical) | Mengirimkan pesanan kue *custom* final dari pembeli ke antrean produksi toko. | **YA (`PENDING_APPROVAL`)** |

---

## 6. Rancangan Skema Database Inti (PostgreSQL)

1. **`users`**: `id`, `name`, `phone_number`, `role` (`owner`, `admin`, `customer`), `password`, `created_at`
2. **`ingredients`**: `id`, `name`, `unit`, `current_stock`, `min_stock_threshold`, `cost_per_unit`, `shelf_life_days`, `next_expiry_date`
3. **`products`**: `id`, `name`, `category`, `price`, `current_stock`, `shelf_life_hours`, `recipe_json` (`JSONB`)
4. **`sales_records`**: `id`, `product_id`, `quantity`, `total_price`, `sold_at` *(diisi data sintetis untuk demo forecasting)*
5. **`custom_cake_drafts`**:
   * `id` (UUID), `customer_id`, `source_channel` (`web`, `whatsapp`)
   * `original_prompt` (text)
   * `custom_spec_json` (**`JSONB`** — menyimpan parameter Three.js)
   * `estimated_price`, `target_date`, `status` (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`)
6. **`agent_sessions`**: `id` (UUID), `user_id`, `role_context`, `channel`, `created_at`
7. **`agent_execution_logs`** *(untuk Transparansi Trace)*:
   * `id`, `session_id`, `step_order`, `thought_summary`, `tool_name`, `tool_arguments` (**`JSONB`**), `tool_result` (**`JSONB`**), `created_at`
8. **`approval_queue`** *(Inti Human-in-the-Loop)*:
   * `id` (UUID), `agent_session_id`, `action_type`, `summary_title`, `payload_json` (**`JSONB`**), `reasoning_text` (text)
   * `status` (`PENDING`, `APPROVED`, `REJECTED`)
   * `reviewed_by` (nullable FK ke `users`), `reviewed_at` (nullable), `review_note` (nullable)

---

## 7. Contoh Kontrak Data Kue 3D (`custom_spec_json`)

```json
{
  "version": "1.0",
  "title": "Pastel Birthday Cake 2-Tier",
  "tiers": [
    { "level": 1, "diameter_cm": 20, "height_cm": 10, "icing_color": "#F8C8DC", "flavor": "vanilla" },
    { "level": 2, "diameter_cm": 14, "height_cm": 8, "icing_color": "#FFF5E4", "flavor": "chocolate" }
  ],
  "toppings": [
    { "type": "strawberry", "count": 8 },
    { "type": "macaron", "count": 4, "color": "#B5EAD7" },
    { "type": "candle", "count": 1 }
  ],
  "topper_text": "Happy 21st!",
  "allergen_notes": ["dairy", "gluten"],
  "budget_limit": 350000
}
```

---

## 8. Arsitektur & Kontrak API Utama (Laravel REST API)

* `POST /api/agent/message` — Endpoint tunggal untuk interaksi agen (dari Web maupun *adapter* WhatsApp). Mengembalikan respons teks + `execution_trace` + `approval_id` (jika ada aksi kritis).
* `GET /api/dashboard/overview` — Ringkasan stok, *low-stock alert*, pesanan aktif, dan rekomendasi produksi.
* `GET /api/approvals` — Daftar antrean `PENDING_APPROVAL` untuk *Human-in-the-Loop*.
* `POST /api/approvals/{id}/decision` — Payload `{ "decision": "APPROVED" | "REJECTED", "note": "..." }`. Mengeksekusi perubahan permanen ke DB jika disetujui.
* `POST /api/custom-cakes/draft` — Membuat/mengupdate *draft* kue 3D dari prompt atau UI.
* `GET /api/custom-cakes/{uuid}` — Mengambil `custom_spec_json` untuk di-render di halaman React + Three.js.
* `POST /api/custom-cakes/{uuid}/submit` — Mengirim pesanan final ke `approval_queue`.
* `POST /api/webhooks/whatsapp` *(Tahap 2)* — Menerima pesan masuk dari gateway WA (Fonnte), memetakan nomor ke `role`, lalu memanggil service yang sama dengan `/api/agent/message`.

---

## 9. Kriteria Teknis Non-Fungsional & Kepatuhan Lomba

1. **Data Sintetis:** Seluruh data penjualan, pelanggan, dan transaksi menggunakan data sintetis/*dummy* (sesuai ketentuan guidebook hal. 13 & 18).
2. **Stabilitas *Live Demo*:** Sediakan tombol *"Reset Demo State"* tersembunyi/khusus admin untuk mengembalikan skenario ke kondisi awal dalam hitungan detik jika terjadi kendala. Siapkan juga *fallback snapshot* jika WebGL Three.js mengalami kendala saat *share screen* Zoom.
3. **Ketersediaan Deployment:** Aplikasi web (React + Laravel + PostgreSQL) wajib aktif tanpa hambatan otorisasi minimal hingga **19 Januari 2027** (batas akhir Voting Juara Favorit).
4. **Deklarasi Orisinalitas & AI:** Cantumkan penggunaan LLM API, Three.js, *library open-source*, dan *boilerplate* di Proposal Teknis, *Pitch Deck*, dan Surat Pernyataan Orisinalitas.
5. **Kelengkapan Berkas Preliminary (sebelum 6 Januari 2027, 23.59 WIB):**
   * Proposal Teknis (maks. 10 halaman isi, PDF maks. 10 MB)
   * Poster Karya (4:5, `1080x1350`, memuat QR Code preview tanpa login)
   * Surat Pernyataan Orisinalitas (PDF maks. 2 MB)
   * Tautan Repositori Publik (dengan `README.md` 9 poin wajib)
   * Tautan Aplikasi Berjalan (*Live Deployment*)
   * Video Demonstrasi (90 detik–3 menit, *one-take* berkelanjutan)

---

## 10. Roadmap Eksekusi (Menuju Deadline 6 Januari 2027)

* **Fase 1 — Foundation & DB (Hari 1–2):** Setup Laravel, PostgreSQL, skema tabel inti, dan *seeder* data sintetis toko roti + resep.
* **Fase 2 — Agent Engine & Approval Gate (Hari 3–4):** Implementasi *tool calling* di Laravel, `agent_execution_logs`, `approval_queue`, dan *endpoint* `/api/agent/message`.
* **Fase 3 — Frontend React & Three.js (Hari 5–6):** Bangun Dashboard Owner (dengan *trace viewer* & *approval gate*) serta halaman *Modular 3D Cake Customizer* berbasis Three.js.
* **Fase 4 — WhatsApp Adapter & Stabilisasi (Hari 7):** Integrasikan *webhook* WhatsApp ke *agent engine* yang sama, uji *end-to-end*, *deploy* ke server publik.
* **Fase 5 — Pengemasan Karya (Hari 8–Final):** Rekam video demo *one-take* (90–180 detik), selesaikan Proposal Teknis, Poster (QR Code), `README.md`, dan unggah ke Dashboard Peserta sebelum 23.59 WIB.