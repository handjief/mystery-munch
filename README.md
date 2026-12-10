# Mystery Munch — Campus Culinary Adventure Game

**Mystery Munch** adalah aplikasi web bertema eksplorasi kuliner kampus. Alih-alih menjadi pencari tempat makan terdekat yang praktis, Mystery Munch menantang mahasiswa keluar dari zona nyaman dengan mengacak **kantin/fakultas, warung, dan menu** lewat mekanik mesin slot—baik dimainkan sendirian (*Solo Quest*) maupun berkelompok (*Team Quest*).

**Live Demo:** [handjief.pythonanywhere.com](https://handjief.pythonanywhere.com)

## Latar Belakang & Masalah yang Diangkat

Aktivitas mencari makan di lingkungan kampus sering kali terjebak dalam pola rutinitas yang monoton. Sebagian besar mahasiswa cenderung hanya makan di kantin fakultasnya masing-masing dan memesan menu yang sama berulang kali.

Di sisi lain, platform digital yang sudah ada dirancang dengan orientasi **efisiensi, jarak terdekat, dan kepraktisan**. Pendekatan tersebut belum menyentuh sisi **eksplorasi** dan **interaksi sosial** di lingkungan kampus. Akibatnya:
1. Mahasiswa jarang mengenal variasi kuliner maupun suasana kantin di fakultas lain.
2. Kantin atau warung yang lokasinya agak tersembunyi atau jauh dari pusat keramaian kampus kurang mendapatkan eksposur dari mahasiswa lintas fakultas.
3. Kegiatan makan siang bersama teman sering kali dihabiskan untuk berdebat menentukan tempat tujuan, namun akhirnya tetap kembali ke pilihan aman yang sama.

**Mystery Munch** hadir bukan untuk mencarikan tempat makan paling praktis, melainkan mengubah rutinitas makan di kampus menjadi sebuah **adventure game**. Pemain tidak dapat memilih fakultas tujuannya sendiri; ketidakpastian lokasi dan jarak inilah yang menjadi inti tantangan untuk mengeksplor sudut-sudut kuliner kampus.

---

## Target Pengguna

1. **Mahasiswa Baru (Maba):** Membantu proses adaptasi dan pengenalan lingkungan kampus lintas fakultas melalui cara yang menyenangkan dan terarah.
2. **Mahasiswa Aktif / Tingkat Lanjut:** Menjadi sarana melepas kejenuhan rutinitas perkuliahan dengan tantangan mencoba warung dan menu baru di luar fakultas asal.
3. **Kelompok Pertemanan & Komunitas Kampus:** Mahasiswa yang sering makan bersama dalam kelompok kecil (2–6 orang) dan menginginkan pengalaman *hangout* atau *challenge* yang lebih interaktif.

---

## Bukti Pendukung (Observasi & Temuan Lapangan)

Perancangan Mystery Munch didasari oleh observasi langsung terhadap kebiasaan makan mahasiswa di area kampus serta diskusi/wawancara singkat dengan rekan mahasiswa:

* **Bias Kedekatan Lokasi:** Berdasarkan pengamatan di jam istirahat kuliah, mayoritas mahasiswa memilih kantin di dalam fakultas sendiri karena faktor kebiasaan dan keengganan berjalan ke fakultas lain tanpa alasan yang jelas.
* **Rendahnya Eksplorasi Lintas Fakultas:** Banyak mahasiswa mengaku belum pernah mengunjungi lebih dari separuh kantin fakultas yang ada di kampusnya hingga semester pertengahan, bukan karena makanannya tidak enak, melainkan karena tidak ada pemicu untuk mencoba.
* **Kendala Keputusan Kelompok:** Saat makan berkelompok, perbedaan selera sering membuat proses memilih tempat menjadi lama, sementara satu warung dengan pilihan menu beragam sebenarnya dapat mengakomodasi selera berbeda jika dikemas sebagai tantangan bersama.

---

### Keunggulan Utama:
* **Mekanik *Team Quest* yang Adil & Seru:** Seluruh anggota *party* (maks. 6 orang) tetap pergi ke **satu warung yang sama** agar tetap berkumpul, tetapi mendapatkan **menu berbeda-beda** sehingga bisa saling mencicipi dan membuka lebih banyak entri di *Pokédex Warung* secara bersamaan.
* **Koleksi Digital Berbasis Eksplorasi Nyata:** Konsep *Pokédex Warung* dan *Paspor Kantin* memberikan rasa pencapaian layaknya bermain gim RPG saat berhasil menaklukkan fakultas baru.
* **Katalog Kurasi Lokal Kampus:** Daftar kantin, warung, harga, hingga kategori (*Makan Siang*, *Paket Komplit*, *Jajan/Ngemil*) disesuaikan khusus dengan ekosistem kantin mahasiswa.

---

## Dampak Positif

1. **Mendorong Eksplorasi & Mengurangi Kebosanan Mahasiswa:** Mengubah rutinitas makan siang yang pasif menjadi pengalaman petualangan yang memicu rasa penasaran dan interaksi antarteman.
2. **Pemerataan Eksposur UMKM / Warung Kantin:** Membantu warung-warung kecil atau kantin fakultas yang lokasinya kurang strategis agar lebih dikenal dan dikunjungi oleh mahasiswa dari berbagai fakultas.
3. **Referensi Kuliner Kampus yang Autentik:** Membangun direktori ulasan dan foto makanan asli dari sesama mahasiswa melalui *Tembok Review*, sehingga membantu mahasiswa lain mengetahui gambaran menu dan porsi sebelum berkunjung.

---

## Fitur Utama

### 1. Arena Spin (Solo Quest & Team Quest)
* **3 Mode Tantangan:**
  * **Makan Siang** — Menentukan kantin, warung, dan satu menu makanan berat.
  * **Paket Komplit** — Otomatis memasangkan makanan utama dengan minuman.
  * **Jajan / Ngemil** — Tantangan ringan untuk camilan atau minuman di sekitar kampus.
* **Solo Quest:** Putar gulungan slot untuk mendapatkan misi aktif lengkap dengan estimasi harga dan potensi poin. Dilengkapi fitur **Reroll** (gratis 1x setiap hari, selanjutnya menggunakan poin) serta tombol **Warung Tutup** untuk menandai warung yang tutup hari itu dan mengacak ulang target baru. Quest tidak memiliki time limit, sehingga jika warung tidak sempat dikunjungi di hari itu, quest dapat diselesaikan esok harinya.
* **Team Quest (Mode Party — Maks. 6 Pemain):**
  * Buat *room* dengan **kode undangan 6 karakter** untuk bermain bersama teman (minimal **2 pemain** untuk memulai *Spin*).
  * Sistem memilih **1 warung tujuan yang sama** untuk seluruh rombongan, namun membagikan **menu yang berbeda-beda** untuk setiap anggota.
  * Ketika *Team Quest* diselesaikan, seluruh menu yang dipesan anggota tim ikut terbuka di **Pokédex Warung** masing-masing pemain.
  * Peran **Host** otomatis berpindah ke anggota lain jika Host keluar dari *party*.

### 2. Penyelesaian Misi & Sistem Poin Dinamis
* **Bukti Foto Wajib:** Pemain wajib mengunggah foto makanan sebagai bukti penyelesaian misi (foto otomatis dikompresi di browser sebelum dikirim). Khusus di *Team Quest*, **Host** mengunggah satu foto bukti yang mencakup menu seluruh tim untuk dipakai bersama.
* **Rating & Ulasan:** Berikan rating bintang 1–5 dan tulis ulasan singkat (minimal 15 karakter untuk bonus poin review).
* **Skor & Rank:** Dapatkan bonus poin saat menaklukkan **kantin baru** dan penyesuaian 50% untuk **Quest Ulangan**, lalu naikkan *rank* mulai dari **Maba Kelaparan** hingga **Legenda Kuliner**.

### 3. Tembok Review
* Galeri ulasan bergaya kartu **Polaroid** yang menampilkan foto bukti, nama pemain, rating bintang, dan ulasan jujur mahasiswa.
* Dilengkapi tab **Semua Review** & **Review Saya** serta filter berdasarkan **Kantin**.

### 4. Pokédex Warung
* Melacak warung mana saja yang masih berstatus misteri dan mana yang sudah terbuka.
* Klik kartu warung untuk melihat seluruh daftar menu yang tersedia beserta menu yang sudah pernah dicicipi.

### 5. Paspor Kantin
* Buku paspor digital yang mencatat stempel resmi setiap kantin/fakultas yang berhasil ditaklukkan lengkap dengan tanggal kunjungan pertama.

### 6. Sistem Akun & Progres
* **Auto-Guest Session:** Pengunjung baru langsung mendapatkan sesi tamu (`Guest_XXXX`) agar bisa langsung bermain tanpa harus mendaftar terlebih dahulu.
* **Akun Permanen:** Pemain dapat mendaftarkan *username* dan *password* (di-*hash* secara aman menggunakan Werkzeug) untuk menyimpan poin, koleksi Pokédex, stempel Paspor, dan riwayat review secara permanen.

---

## Tech Stack & Arsitektur

| Lapisan | Teknologi | Peran |
| :--- | :--- | :--- |
| **Frontend** | HTML5, CSS3, Vanilla JS | Tampilan *dashboard* (`templates/index.html`), animasi gulungan slot, kompresi foto di browser, dan *polling* sinkronisasi *party* (`static/js/app.js`). |
| **Backend** | Python, Flask | Server API, autentikasi sesi, *Solo Quest Engine*, manajemen *Party Multiplayer*, dan penyelesaian misi (`app.py`). |
| **Game Data** | Python Dictionary/Config | Aturan skor, daftar *rank*, serta katalog kantin, warung, dan menu (`data.py`). |
| **Database** | SQLite + Flask-SQLAlchemy | Menyimpan tabel `User`, `Review`, `Party`, dan `PartyMember` (`instance/mystery_munch.db`). |
| **Hosting** | PythonAnywhere | *Deployment* berbasis WSGI yang terhubung dengan repositori GitHub. |

---

## Struktur Proyek

```text
mystery-munch/
├── app.py                 # Server Flask, model database SQLAlchemy, & endpoint API
├── data.py                # Data katalog kantin, warung, menu, skor, & jenjang rank
├── requirements.txt       # Daftar dependensi Python
├── procfile               # Konfigurasi start server WSGI
├── templates/
│   └── index.html         # Halaman utama aplikasi (4 tab utama & modal)
└── static/
    ├── css/
    │   └── style.css      # Stylesheet utama & tata letak responsif
    └── js/
        └── app.js         # Logika interaksi UI, animasi slot, kompresi foto, & API fetch
```

---

## Cara Menjalankan Secara Lokal

1. **Clone repositori ini:**
   ```bash
   git clone https://github.com/handjief/mystery-munch.git
   cd mystery-munch
   ```

2. **Buat dan aktifkan *virtual environment*:**
   ```bash
   python -m venv venv
   # Windows (PowerShell):
   .\venv\Scripts\Activate.ps1
   # macOS / Linux:
   source venv/bin/activate
   ```

3. **Instal dependensi:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Jalankan aplikasi:**
   ```bash
   python app.py
   ```
   Buka browser dan akses `http://127.0.0.1:5000`. Database SQLite (`instance/mystery_munch.db`) akan otomatis dibuat saat aplikasi pertama kali dijalankan.