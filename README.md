# PKH-KU
Aplikasi PKH-KU berbagai akun pendamping


## PKH-KU · Migrasi awal Tahap 23
Gunakan proyek Supabase kosong khusus uji. Jalankan setiap migrasi SQL dalam supabase/migrations sesuai urutan nama sekali melalui SQL Editor. Buat akun email uji di Auth dan tambahkan profil pendamping melalui Table Editor dengan akun berisi UUID pengguna. Salin .env.example menjadi .env.local dan isi URL dan publishable key proyek. Jangan pakai service role. Jalankan npm ci, npm test, npm run build dan npm run dev dengan Node 24.

Login email sementara menggantikan nama pengguna untuk pengujian. Sesi berakhir saat halaman dimuat ulang. Uji dua akun dan periksa pembatasan data sebelum memakai data nyata. Uji lokal memakai PGlite dan simulasi auth.uid(). Belum ada impor, paginasi, akses ketua/admin, mutasi, P2K2, komitmen, rekonsiliasi, lampiran atau cetak. Jangan pindahkan kata sandi lama. Pertahankan sistem lama hingga semua alur lolos uji dan jumlah data direkonsiliasi per pendamping.
