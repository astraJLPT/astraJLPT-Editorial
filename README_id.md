[English](README.md) · [日本語](README_ja.md) · **Bahasa Indonesia** · [Tiếng Việt](README_vi.md) · [简体中文](README_zh_Hans.md) · [繁體中文](README_zh_Hant.md) · [العربية](README_ar.md) · [tolong bantu terjemahin](astraJLPT/locale/README.md)

# astraJLPT-Editorial

pertama kalinya disini? nih coba lihat websitenya.

**Website:** https://astrajlpt.github.io/astraJLPT-Editorial/

![Pilihan level dan pengaturan pembaca astraJLPT](additional-assets/readme/site-overview.webp)

repo ini berisi bagian tertulis JLPT dalam HTML, PDF, dan JSON. Kamu bisa latihan di browser yang menyimpan jawabanmu, mengunduh PDF yang tertata rapi, atau kasih aja JSON ke LLM kamu buat ditanyain apa aja yang kamu mau.

Pilih **Menyimak** di halaman N1–N3. Jika kamu membukanya dari soal tertulis, pengatur waktu yang sedang berjalan akan dijeda. Jawaban dan posisi pemutaran disimpan terpisah. Audio dari [JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook) memerlukan koneksi internet.

## Aku mau mencetak PDF-nya

Unduh [PDF](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs) atau [PDF tanpa rubi](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs-norubi).

rubi adalah ふりがな.

Atau, klik tautan **PDF ↗** di website untuk membuka edisi PDF yang sesuai.

<details>
<summary>Jelaskan pdfs vs PDF acuan utama</summary>

PDF di [`astraJLPT-Assets/pdfs/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs) dan [`astraJLPT-Assets/pdfs-norubi/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs-norubi) adalah edisi yang ditata menggunakan `pdf-render/`. PDF acuan utama adalah dokumen rujukan di [`astraJLPT-Assets/principals/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/principals) atau `additional-assets/principals` supaya ukuran website tetap di bawah 1GB. Semua PDF bisa dibuka lewat tautan di menu `levels/` di website (beberapa tautan hanya muncul saat mode developer aktif), atau kamu bisa mengunduhnya satu per satu dari GitHub, boleh juga.

</details>

## Aku mau bertanya ke LLM tentang soal-soalnya

Unduh **semua soal latihan tertulis JLPT** sebagai 5 berkas JSON di [JSON siap pakai untuk AI](ai-ready-json/). Lampirkan ke LLM kamu dan bilangin untuk merujuk ke berkas-berkas itu setiap kali kamu bertanya tentang JLPT. Tiap berkas berukuran di bawah 9 MB dan dibuat dari `editorial-json/`. Untuk sebagian besar tugas analisis, ini sudah cukup.

## ringkasan

Koleksi saat ini memiliki 204 unit yang mencakup Vocabulary (語彙), Grammar (文法), dan Reading (読解): N1–N5 modern, Level 1–4 lama, buku latihan resmi, dan contoh soal. Beberapa unit belum lengkap; bagian yang hilang dan keputusan-keputusan sementara dicatat.

Kesalahan diperbaiki oleh LLM, GPT-6 Astra, dengan tingkat penalaran maksimum (max). Artinya, model membandingkan bukti yang tersedia dan membuat koreksi editorial; bukan berarti semua kesalahan telah ditemukan atau setiap rekonstruksi sudah pasti. Catatan tinjauan publik menjelaskan perbaikan sementara, alternatif, dan kekurangan yang tersisa.

## Cara membaca catatan editorial

Berkas `unresolved_cases_<unit>.jsonl` memuat kasus terbuka dan tertutup. Kasus terbuka mencakup pertanyaan yang belum diputuskan (`unresolved`) serta perbaikan yang sudah diterapkan namun masih perlu ditinjau (`provisional_fix`). Kasus tertutup (`resolved`) sudah diputuskan untuk edisi latihan. Tingkat keyakinan menunjukkan kekuatan bukti rekonstruksi. Bukti baru dapat membuka kembali kasus tersebut.

Pemilik proyek dapat memutuskan sendiri, menyetujui usulan tertentu dari Codex, atau mendelegasikan verifikasi kepada Codex. Jika asal keputusan tidak diketahui, catatan menyatakannya. Pemilik juga bisa meninjau suatu kasus dan membiarkannya terbuka. Persetujuan penerapan secara kelompok hanya mengizinkan pelaksanaan. Perbedaan dari sumber utama tetap dicatat selama edisi latihan berbeda.

[Definisi dan contoh dalam bahasa Inggris](README.md#project-glossary)

[Lanjutkan membaca dalam bahasa Inggris](README.md#developers-and-auditors)
