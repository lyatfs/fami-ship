# Kết quả thử TFVN ONNX + Gemini

**Kết luận: chưa bật TFVN vào ứng dụng.** Trong lần thử này, không có câu nào chuyển từ không đạt sang đạt khi thêm TFVN; một câu giảm chất lượng. Giữ Gemini hiện tại và xử lý điểm nghẽn của bộ chuẩn hóa dữ liệu trước.

## Phạm vi và môi trường

- Thời điểm bắt đầu UTC: 2026-12-20T11:55:48.768Z.
- Model Gemini: `gemini-3.5-flash-lite`; cùng key/project/quota hiện có, không retry, không đổi billing.
- 20 câu đại diện do người phát triển soạn theo nghiệp vụ, bao gồm một câu lỗi nguyên văn của người dùng. Không phải mẫu log sản xuất ngẫu nhiên. Có thêm 3 cặp lặp lại: tổng 23 cặp / 46 lượt Gemini thật.
- TFVN: INT8 ONNX CPU, beam 4, guard của tác giả, 2 threads; Python 3.12, ONNX Runtime 1.22.1, tokenizers 0.22.2, NumPy 2.2.6.
- CPU: AMD Ryzen AI 9 H 365 w/ Radeon 880M. Nạp worker/mô hình: 248 ms (không cộng vào từng lượt).
- Revision model: `cb736b2dd3a7732efcb27418736cf4b10e52d9b2`. Source beam/guard: `1142302294491208bf771f772a1967db610a7b91`.
- Model + tokenizer + guard/vocab: 21,61 MB. Môi trường venv thử nghiệm: 141,73 MB, chưa tính bộ Python/cache dùng chung.
- Không tạo/lưu vận đơn. Không thay mã production trong lượt thử này.

## Kết quả 20 câu độc lập

| Chỉ số | Gemini hiện tại | TFVN + Gemini |
| --- | ---: | ---: |
| Câu đạt toàn bộ trường được chấm | 19/20 | 18/20 |
| Trường đạt | 63/64 | 61/64 |
| Thời gian trung bình server-side | 1.578 ms | 1.778 ms |
| Trung vị server-side | 1.394 ms | 1.556 ms |
| P95 (nearest-rank, mẫu nhỏ) | 2.190 ms | 2.791 ms |
| Lỗi provider/request | 0 | 0 |

Dấu chấm trong bảng thời gian là phân cách hàng nghìn: 1.578 ms = 1,578 giây. Trung bình tăng khoảng 200 ms (~12,7%). Đây là đo end-to-end phía server, không gồm chờ giữa lượt hay mạng trình duyệt. Không thể suy ra tốc độ toàn hệ thống chỉ từ một lượt thử nhỏ.

Tính cả 3 cặp lặp: baseline đạt 21/23 câu và 71/73 trường; combined đạt 20/23 câu và 69/73 trường. Thời gian trung bình lần lượt 1.524/1.741 ms (+217 ms). TFVN xử lý cục bộ có trung vị 284 ms và P95 410 ms; khác biệt thời gian tổng còn chịu dao động Gemini/mạng.

## Những gì đã phát hiện

1. **Chưa có lợi ích về độ đúng trên bộ này.** Các câu chuẩn, viết tắt, không dấu, đảo thông tin, COD 1tr2 và câu dài đều đã được Gemini hiện tại xử lý ở các trường chấm điểm.
2. **TFVN có thể làm hỏng dữ liệu soạn đơn.** 4/23 gợi ý bị loại vì đổi/mất chữ số: unaccented, abbreviation, prices, brand. Ví dụ `1tr2` có lúc thành `1 triệu`, mất phần 200.000. Các bản đó không được đưa cho Gemini làm gợi ý.
3. **Có biến thể giảm chất lượng ở pipeline combined.** Mẫu `1 gói kẹo kera 500g` bị giữ 500g trong mô tả hàng và để trống khối lượng; baseline tách đúng. Gợi ý của mẫu này đã bị loại, nên không thể kết luận TFVN trực tiếp gây lỗi; khác biệt prompt/đóng gói và tính biến động của Gemini cũng có thể ảnh hưởng.
4. **Điểm nghẽn COD nằm ở hậu xử lý.** Với `thu hộ giùm tui 250k nha`, cả hai luồng đều trích `codText = "thu hộ giùm tui 250k"`, nhưng parser hiện tại không chấp nhận nhãn có `giùm tui`. Hai lượt lặp đều giữ kết quả này. Thêm NLP không sửa được quy tắc parser.
5. **Câu 1 tỉ 2 không được biến thành 1 triệu 2.** Việc không điền COD được chấm là bảo toàn giới hạn nghiệp vụ hiện tại, không phải đã xử lý đầy đủ đơn vị tỷ.
6. **Không giải quyết danh mục địa chỉ.** Mã khu vực vẫn phụ thuộc dữ liệu vùng giao hàng đang hoạt động. Chưa chấm độ chính xác toàn bộ tỉnh/phường/quận trong benchmark này.

## Chi tiết từng cặp

“Đạt” chỉ có nghĩa tất cả trường khai báo trước trong cases.json đúng; không phải mọi trường vận đơn đã đầy đủ. “Không đạt” gồm sai/thiếu trường theo tiêu chí. Chuỗi được so sánh không phân biệt dấu/hoa thường/khoảng trắng; số so sánh chính xác. Ghi chú phương pháp đầy đủ trong README của benchmark.

| Mẫu | Baseline | Combined | Baseline ms | Combined ms | TFVN ms |
| --- | --- | --- | ---: | ---: | ---: |
| clean | Đạt | Đạt | 1534 | 2766 | 147 |
| long | Đạt | Đạt | 2151 | 1563 | 167 |
| unaccented | Đạt | Đạt | 2863 | 2601 | 180 |
| reordered | Đạt | Đạt | 1259 | 2791 | 112 |
| abbreviation | Đạt | Đạt | 1196 | 1370 | 137 |
| typo-cod | Đạt | Đạt | 1094 | 1212 | 125 |
| typo-weight | Đạt | Đạt | 1964 | 1375 | 284 |
| typo-request | Đạt | Đạt | 2190 | 1646 | 307 |
| no-cod | Đạt | Đạt | 1848 | 1723 | 230 |
| paid | Đạt | Đạt | 1975 | 1924 | 319 |
| prices | Đạt | Đạt | 2009 | 2948 | 499 |
| brand | Đạt | Không đạt | 1777 | 1763 | 410 |
| billion-user | Đạt | Đạt | 1271 | 1549 | 371 |
| ambiguous-price | Đạt | Đạt | 1154 | 1396 | 229 |
| conflicting | Đạt | Đạt | 1147 | 1444 | 260 |
| ml-unit | Đạt | Đạt | 1135 | 1464 | 366 |
| slang | Không đạt | Không đạt | 1274 | 1589 | 319 |
| no-phone | Đạt | Đạt | 1025 | 1458 | 217 |
| district | Đạt | Đạt | 1513 | 1484 | 380 |
| phone-spacing | Đạt | Đạt | 1184 | 1502 | 345 |
| long-repeat | Đạt | Đạt | 1159 | 1583 | 409 |
| typo-cod-repeat | Đạt | Đạt | 1180 | 1414 | 253 |
| slang-repeat | Không đạt | Không đạt | 1155 | 1484 | 322 |

## Nguyên văn 20 câu đã kiểm thử

Đạt chỉ áp dụng cho các trường được chấm; các mẫu tiền mơ hồ/vượt giới hạn được kỳ vọng để trống COD. Không khẳng định mã địa chỉ đã đầy đủ. Thời gian tính bằng giây.

| # | Câu nhập | Gemini | TFVN + Gemini |
| --- | --- | --- | --- |
| 1 | Gửi cho An, 0987654321, 175 Ngõ Quỳnh Hà Nội, 2 áo, nặng 500g, thu hộ 450k. | Đạt / 1.53 s | Đạt / 2.77 s |
| 2 | Gửi cho An 2 áo tới 175 Ngõ Quỳnh Hà Nội, 0987654321, nặng 500g, thu hộ giúp mình 1 triệu 2 | Đạt / 2.15 s | Đạt / 1.56 s |
| 3 | gui cho An 2 ao, sdt 0987654321, dc 175 Ngo Quynh Ha Noi, nang 500g, thu ho 1tr2 | Đạt / 2.86 s | Đạt / 2.60 s |
| 4 | 1tr2 cod, 500g, 2 áo, 0987654321, 175 Ngõ Quỳnh Hà Nội, gửi An | Đạt / 1.26 s | Đạt / 2.79 s |
| 5 | gui c Lan, sdt 0987654321, dc 12 Le Loi Ha Noi, 1 ao 500g, cod 250k | Đạt / 1.20 s | Đạt / 1.37 s |
| 6 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo 500g, thu họ 250k | Đạt / 1.09 s | Đạt / 1.21 s |
| 7 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo, nặg 500g, thu hộ 250k | Đạt / 1.96 s | Đạt / 1.38 s |
| 8 | Gưỉ cho An 0987654321, 12 Lê Lợi Hà Nội, 1 áo 500g, COD 250k | Đạt / 2.19 s | Đạt / 1.65 s |
| 9 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo 500g, ko thu hộ | Đạt / 1.85 s | Đạt / 1.72 s |
| 10 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo 500g, khách ck đủ rồi, ko thu hộ | Đạt / 1.98 s | Đạt / 1.92 s |
| 11 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo 500g, giá áo 1tr2, ship 30k, khai giá 1tr5, COD 800k | Đạt / 2.01 s | Đạt / 2.95 s |
| 12 | Gửi Hồng Anh 0987654321, số 3 đường Thanh Nhàn, Hà Nội, 1 gói kẹo kera 500g, thu hộ 1tr2 | Đạt / 1.78 s | Không đạt / 1.76 s |
| 13 | gửi hồng anh, số 3 đường thanh nhàn, phường hai bà trưng, hà nội. 1 gói kẹo kera thu hộ 1 tỉ 2 | Đạt / 1.27 s | Đạt / 1.55 s |
| 14 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo 500g, 1 triệu 2 | Đạt / 1.15 s | Đạt / 1.40 s |
| 15 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo, thu hộ 250k hoặc 350k | Đạt / 1.15 s | Đạt / 1.44 s |
| 16 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 chai sữa 250ml, nặng 500g, COD 120k | Đạt / 1.14 s | Đạt / 1.46 s |
| 17 | Gửi An 0987654321, 12 Lê Lợi Hà Nội, 1 áo 500g, thu hộ giùm tui 250k nha | Không đạt / 1.27 s | Không đạt / 1.59 s |
| 18 | Gửi An tới 12 Lê Lợi Hà Nội, 1 áo 500g, thu hộ 250k | Đạt / 1.02 s | Đạt / 1.46 s |
| 19 | Gửi An 0987654321, 12 Lê Lợi, quận Hai Bà Trưng, Hà Nội, 1 áo 500g, thu hộ 250k | Đạt / 1.51 s | Đạt / 1.48 s |
| 20 | Gửi An, 0987 654 321, 12 Lê Lợi Hà Nội, 1 áo, nặng 0,5kg, thu hộ 250.000đ | Đạt / 1.18 s | Đạt / 1.50 s |

## Hướng tiếp theo

Ưu tiên tách **nhận diện ý nghĩa** khỏi **kiểm tra số tiền**: Gemini chọn trường COD và đoạn biểu diễn số tiền có căn cứ; backend đổi số tiền/đơn vị và kiểm tra giới hạn mà không yêu cầu toàn bộ nhãn phải khớp một danh sách câu cố định. Vẫn giữ kiểm tra số âm, mâu thuẫn, nhầm tiền hàng/phí ship và yêu cầu xác nhận khi mơ hồ. Đây là đề xuất tiếp theo, chưa triển khai trong thử nghiệm này.

TFVN chỉ được giữ như ứng viên thử nghiệm; chưa đủ bằng chứng để tăng độ phức tạp và độ trễ của luồng chính.

## Tái lập và bằng chứng

- Mã chạy, dataset, license và hướng dẫn: `backend/scripts/experiments/tfvn/`.
- Kết quả rút gọn kèm báo cáo: `tfvn-benchmark-results.json` (không chứa API key).
- Raw output, thời gian và bản chuẩn hóa chi tiết: `backend/.runtime/tfvn/results.json`, `summary.json`, `benchmark.jsonl` (chỉ lưu cục bộ, Git bỏ qua).
- Một lần chạy lại tiêu thụ tối đa 46 lượt Gemini; quota guard chung sẽ dừng nếu hết hạn mức.
