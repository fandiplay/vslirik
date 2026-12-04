/* =====================================================================
 *  DATA untuk aitakatta.html & render-video.js — isi semuanya di sini.
 *
 *  lirik  : satu baris = satu baris kode. Format bebas:
 *             //komentar             -> diketik sebagai komentar
 *             Nama(a, b) {           -> header function
 *             objek.method("teks")   -> pemanggilan, string berwarna
 *             }                      -> penutup (opsional)
 *             # catatan              -> tidak diketik
 *           Directive opsional: @start mm:ss.xx · @lead 2.5 · @jeda 3
 *  timing : LRC [mm:ss.xx]. Timestamp dipasang berurutan ke baris isi
 *           (komentar & pemanggilan); header, "}", baris kosong dilewati.
 *           Timing dari tengah lagu otomatis digeser ke awal video.
 *  audio  : path file lagu, relatif ke aitakatta.html (lagu utuh atau potongan).
 *           Otomatis dipotong mulai @start / timestamp pertama - @lead.
 *  audioMulai : kalau file audio SUDAH dipotong, waktu lagu di detik ke-0
 *           file itu (mis. "02:10.00"). Lagu utuh: "0".
 * ===================================================================== */
window.AITAKATTA = {
  lirik: `
//baris 1
//baris 2

Aitakatta(jika, kamu) {
 kamu.contoh("baris 3")
 // baris 4
 kamu.contoh("baris 5")
 // baris 6
 jika.contoh("baris 7")
 // baris 8
 jika.contoh("baris 9")
 // baris 10

}
`,

  timing: `
[02:12.82] baris 1
[02:17.27] baris 2
[02:27.81] baris 3
[02:32.84] baris 4
[02:37.82] baris 5
[02:42.64] baris 6
[02:47.71] baris 7
[02:52.74] baris 8
[02:57.88] baris 9
[03:02.70] baris 10
`,

  audio: "audio.mp3",
  audioMulai: "0",

  kecepatan: 70, // ms per huruf (maksimum; otomatis dipercepat kalau jarak timing sempit)
  jeda: 3,       // detik tahan di baris terakhir sebelum kamera mundur
};
