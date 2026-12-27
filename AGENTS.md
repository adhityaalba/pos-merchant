# Panduan pengembangan pos-merchant

**Larangan Git untuk semua agen.** Dilarang menjalankan `git commit`, `git push`, dan `git pull` pada ketiga repo, termasuk lewat alias, skrip, IDE, API, atau alat lain. Serahkan ketiganya kepada pengembang. Aktivitas Git lainnya, termasuk baca-saja, memerlukan persetujuan eksplisit terlebih dahulu.

Baca [panduan bersama](../_kit/README.md) saat memulai sesi. Sinkronisasi file memakai Mutagen. Jangan mengubah folder kerja pengembang lain.

Jalankan `graphify update .` dari folder ini saat mulai bekerja dan setelah mengubah kode. Gunakan `graphify query` sebelum menelusuri implementasi dan catat hasil pembaruan graph saat menyerahkan pekerjaan.

Ikuti [panduan agen kit POS](../AGENTS.md), termasuk larangan dan persetujuan Git, serta [standar komponen UI dan struktur kode](../docs/development.md).

Untuk tugas BE, ikuti [aturan migrasi dan database lokal](../_kit/db/README.md). Setiap perubahan skema atau transformasi data persisten wajib menyertakan migrasi SQL baru dan langkah pengujian FE.
