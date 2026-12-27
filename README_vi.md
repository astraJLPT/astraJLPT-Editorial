[English](README.md) · [日本語](README_ja.md) · [Bahasa Indonesia](README_id.md) · **Tiếng Việt** · [简体中文](README_zh_Hans.md) · [繁體中文](README_zh_Hant.md) · [العربية](README_ar.md) · [giúp mình dịch nhé](astraJLPT/locale/README.md)

# astraJLPT-Editorial

<!-- AI translation draft. -->

nếu mới ghé qua, xem thử trang web nhé.

**Trang web:** https://astrajlpt.github.io/astraJLPT-Editorial/

![Chọn trình độ và cài đặt trang đọc astraJLPT](additional-assets/readme/site-overview.webp)

repo này có các phần thi viết của JLPT ở dạng HTML, PDF và JSON. Bạn có thể luyện trên trình duyệt có lưu tiến độ, tải PDF nhẹ mà trình bày đẹp, hoặc đưa JSON cho LLM agent để hỏi hay nhờ làm bất cứ gì bạn muốn.

Chọn **Nghe hiểu** trên trang N1–N3. Khi bạn chuyển sang phần nghe từ đề thi viết, đồng hồ đang chạy sẽ tạm dừng. Câu trả lời và vị trí phát được lưu riêng. Bạn cần kết nối Internet để nghe âm thanh từ [JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook).

## Muốn in PDF?

Tải [PDF](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs) hoặc [PDF không rubi](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs-norubi) (rubi là ふりがな).

Hoặc bấm link **PDF ↗** trên trang web để mở bản PDF tương ứng.

<details>
<summary>Giải thích pdfs và PDF nguồn chính</summary>

Các PDF trong [`astraJLPT-Assets/pdfs/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs) và [`astraJLPT-Assets/pdfs-norubi/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs-norubi) là bản mình tự dàn lại bằng `pdf-render/`. Còn PDF nguồn chính là tài liệu tham chiếu, nằm trong [`astraJLPT-Assets/principals/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/principals) hoặc `additional-assets/principals` cho vừa giới hạn 1GB của trang web. Bạn mở được tất cả qua các link ở trang chọn trình độ `levels/` (một số chỉ hiện khi bật chế độ nhà phát triển), hoặc tải từng tệp từ GitHub, cách nào cũng được.

</details>

## Muốn hỏi LLM về các đề?

Tải **tất cả các đề luyện tập phần thi viết** dưới dạng 5 tệp JSON ở [AI-ready JSON](ai-ready-json/). Đính kèm cho LLM và bảo nó tham khảo các tệp mỗi khi bạn hỏi gì liên quan đến JLPT. Mỗi tệp dưới 9 MB và được tạo từ `editorial-json/`. Với phần lớn tác vụ phân tích thì vậy là đủ.

## tóm tắt

Bộ sưu tập hiện có 204 đề (unit) về từ vựng, ngữ pháp và đọc hiểu: N1–N5 hiện đại, các trình độ 1–4 của hệ thi cũ, sách luyện đề chính thức và đề mẫu. Một số đề còn thiếu câu; các phần thiếu và lựa chọn tạm thời đều được ghi lại.

LLM GPT-6 Astra đã sửa các lỗi, ở mức suy luận tối đa. Tức là nó đối chiếu các bằng chứng có sẵn rồi chỉnh sửa; không có nghĩa là mọi lỗi đều đã được tìm ra, hay mọi phần phục dựng đều chắc chắn. Các bản ghi rà soát công khai giải thích những chỗ sửa tạm thời, các phương án khác và phần còn thiếu.

## Cách đọc hồ sơ biên tập

Tệp `unresolved_cases_<unit>.jsonl` lưu cả vụ việc còn mở và đã chốt. Vụ việc còn mở gồm vấn đề chưa ngã ngũ hoặc còn thiếu dữ liệu (`unresolved`) và bản sửa đã áp dụng nhưng vẫn cần xem xét (`provisional_fix`). Trạng thái `resolved` nghĩa là đã chốt cho bản luyện tập. Độ tin cậy cho biết bằng chứng phục dựng mạnh đến đâu. Bằng chứng mới có thể khiến vụ việc được mở lại.

Chủ dự án có thể tự quyết định, phê duyệt một đề xuất cụ thể của Codex hoặc ủy quyền cho Codex xác minh. Nếu chưa rõ ai quyết định, hồ sơ sẽ ghi rõ điều đó. Chủ dự án có thể đã xem và vẫn để ngỏ. Phê duyệt theo nhóm chỉ cho phép triển khai. Khi bản luyện tập khác nguồn chính, điểm khác biệt vẫn được ghi nhận dù vụ việc đã chốt.

[Định nghĩa và ví dụ bằng tiếng Anh](README.md#project-glossary)

[Đọc tiếp bằng tiếng Anh](README.md#developers-and-auditors)
