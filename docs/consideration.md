# Pertimbangan pendekatan Kinetic Studio

Pendekatan dari impor YouTube sampai ekspor MP4 cocok untuk memperbanyak katalog dengan gaya visual yang konsisten. Satu player menangani seluruh lagu, sementara editor bisa menyesuaikan timing dan koreografi per lagu. Bagian yang paling membutuhkan penilaian editor adalah kecocokan teks dengan vokal dan pemilihan momen yang perlu ditonjolkan.

## Kelebihan dan kekurangan

| Pendekatan | Kelebihan | Kekurangan |
| --- | --- | --- |
| Satu player untuk seluruh katalog | Lagu baru cukup ditambahkan sebagai data. Perbaikan kamera dan tipografi bisa diterapkan ke banyak lagu sekaligus. | Perubahan koreografi default juga bisa menggeser tampilan lagu lama. Timing yang valid tetap bisa menghasilkan gerakan kamera yang menutup kata penting. [Cara kerja studio](../studio/README.md) |
| Sinkronisasi lirik bertahap | Lirik bertimestamp yang cocok bisa langsung dipakai. Editor bisa memperbaiki bagian yang meleset dengan Whisper pada potongan terpilih atau menandai awal baris sambil mendengarkan. | Sistem memprioritaskan kandidat LRCLIB bertimestamp dengan selisih durasi maksimal dua detik. Dua versi lagu bisa memenuhi batas itu meski vokalnya masuk pada waktu berbeda. [Pemilihan lirik dan sinkronisasi](../studio/server/imports.mjs) |
| AI mengubah lirik menjadi kode dan memberi arahan kamera | Editor mendapat draf yang bisa langsung diputar dan disunting. Konverter sederhana menangani keluaran AI yang bermasalah. Koreografi khusus tersedia untuk lagu yang memerlukan pengarahan lebih detail. | Durasi ketikan di dalam frasa dibagi antara lain berdasarkan panjang teks. Awal frasa bisa tepat, tetapi kata yang ingin ditonjolkan baru muncul setelah aksen vokalnya lewat. [Pembagian timing](../studio/server/lyric-code.mjs) |
| Ekspor MP4 di browser | Pengguna bisa mengekspor langsung dari player tanpa membebani server dengan render setiap video. | Keberhasilan ekspor bergantung pada dukungan encoder di perangkat. Preview yang lancar belum menjamin HP bisa menyelesaikan ekspor pada resolusi dan frame rate pilihan. [Pemeriksaan encoder](../studio/app.js) |

## Hasil pemeriksaan

Pada 3 Desember 2026, seluruh 12 entri katalog lolos validasi lokal, termasuk satu lagu uji. Sepuluh memakai koreografi default dan dua memakai koreografi khusus. Pemeriksaan mencakup pemuatan data lagu, keberadaan file audio, dan timing token dalam durasi klip. Sinkronisasi terhadap vokal dan keberhasilan ekspor di HP belum diuji dalam penilaian ini. [Validator lagu](../studio/check-songs.mjs)

## Dasar keputusan berikutnya

Pertahankan arsitektur saat ini. Untuk menentukan prioritas perbaikan, ukur berapa menit koreksi manual yang dibutuhkan sejak draf pertama sampai satu klip layak tayang. Catat waktu koreksi timing vokal dan waktu memoles visual secara terpisah agar terlihat bagian mana yang paling banyak menyita waktu editor.

## Penerapan timing per kata

Preview dan ekspor memakai waktu vokal untuk ketikan. Envelope beat tetap menggerakkan aksen visual. Editor dapat memutar ulang satu frasa, menggeser semua frasa dalam potongan, mengoreksi satu kata, serta memilih aksen atau kamera. Data review disimpan terpisah dari kode yang dibuat ulang. [Alur review](../studio/README.md)

Uji awal memakai 25 detik dari masing-masing audio. Frasa dipilih untuk katalog jika sekurangnya 75% kata cocok dengan transkripsi dan waktu mulai frasanya berada dalam satu detik dari timestamp sebelumnya.

| Lagu | Frasa yang diperbarui | Kata yang cocok di frasa tersebut | Perbandingan 15 detik |
| --- | ---: | ---: | --- |
| That’s So True | 2 | 15 dari 16 | [Putar perbandingan](../songs/that-s-so-true/previews/timing-ab.mp4) |
| Hall of Fame | 6 | 59 dari 61 | [Putar perbandingan](../songs/the-script-hall-of-fame/previews/timing-ab.mp4) |

Dalam video, kiri memakai pembagian waktu per baris dan kanan memakai waktu kata di frasa terpilih. Kecocokan teks dengan transkripsi mengukur cakupan. Penilaian ketepatan saat vokal masuk tetap memerlukan review pendengar. Untuk menilai manfaatnya, editor dapat mencatat menit koreksi timing dan visual secara terpisah saat membuat lagu.
