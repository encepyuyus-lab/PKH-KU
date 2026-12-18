# PKH-KU
Aplikasi PKH-KU berbagai akun pendamping

## Menjalankan versi uji
Gunakan Node 24 dan npm ci. Salin .env.example menjadi .env.local dan isi URL serta publishable key Supabase. Jangan gunakan service role. Jalankan npm test, npm run build dan npm run dev. Untuk proyek baru saja, terapkan berkas SQL di supabase/migrations secara berurutan. Jangan jalankan ulang migrasi yang sudah tercatat.

## Pengaturan akses
1. Atur Site URL Auth sesuai alamat aplikasi uji dan pastikan pendaftaran email serta konfirmasi email diaktifkan. Daftar, verifikasi email, kemudian masuk. Sesi tetap aktif saat halaman dimuat ulang di tab yang sama. Tekan Keluar setelah selesai.
2. Pemilik proyek memilih Admin Pusat pertama. Verifikasi identitas dan email di Authentication → Users. Di Table Editor → admin_pusat tambahkan satu baris dengan akun diisi UUID pengguna yang sudah diverifikasi. Jangan memberikan peran otomatis kepada pendaftar pertama.
3. Pengguna tanpa tugas melihat ID akun sendiri. Sampaikan ID secara pribadi. Periksa identitas dan ID sebelum memberi akses. Admin Pusat mendaftarkan pendamping dan mengaktifkan atau menonaktifkan profil. Peran admin saja tidak memberi akses baca KPM.
4. Pendamping dapat menambah kelompok dan KPM. Buka kelompok untuk memasukkan ID ketua. Mengganti ID memindahkan akses dan mengosongkannya melepas akses. Satu akun ketua hanya bisa ditautkan ke satu kelompok. Gunakan akun terpisah untuk tiap peran.
5. Ketua dapat mengelola KPM dan mengirim laporan hanya untuk kelompoknya. Menonaktifkan profil pendamping memblokir permintaan data baru dari pendamping dan ketua bawahannya. Data yang sudah tampil dapat tetap terlihat hingga pemuatan ulang. Penonaktifan profil tidak menghapus akun Auth.

## Alur kerja

- Dashboard menampilkan profil, capaian per bulan, koreksi dan jadwal. Perubahan periode di Dashboard diterapkan saat membuka menu.
- Daftar KPM mendukung pencarian, perubahan rincian dan foto. Pendamping dapat memindahkan anggota. Riwayat laporan tetap di kelompok asal.
- Pendamping membuka periode komitmen serta tahap pencairan. Ketua mengirim laporan beserta bukti. Pendamping meninjau, menyetujui atau meminta koreksi.
- Presensi P2K2 mendukung jadwal, pertemuan gabungan, absensi, paraf dan foto baru. Pencetakan dapat dilakukan per kegiatan atau per bulan.
- Data lama tidak disimpan di repositori. Migrasi skema tidak mengimpor data sumber. Arsip foto lama di Drive tidak otomatis dipindahkan.
- Jalankan npm test dan npm run build. Gunakan data simulasi untuk uji pengiriman dan koreksi sebelum memakai data operasional. Jangan menaruh kredensial pengguna atau kunci server di kode klien.

## Cloudflare Workers Builds
Hubungkan cabang main ke Worker pkh-ku. Gunakan Node 24, build command `npm run build` dan deploy command `npm run deploy`. Perintah deploy memakai Cloudflare CLI untuk menerbitkan isi dist saja. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY di variabel build sebelum build pertama. Keduanya dapat dibaca pengunjung. Jangan gunakan secret key atau service_role. Setelah penerbitan, sesuaikan Site URL di Supabase Auth.
