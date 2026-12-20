# Nhận diện tiền thu hộ trong ngôn ngữ tự nhiên

## Thay đổi

- Chuẩn hóa các cách viết COD 1tr2, 1tr2 cod, thu hộ giúp mình 1 triệu 2 thành 1.200.000 đồng.
- Gemini trích nguyên văn; backend kiểm tra nhãn thu hộ, đơn vị và tính đầy đủ của đoạn tiền.
- Schema mỗi yêu cầu giới hạn phoneRef vào danh sách mã điện thoại đã che của chính yêu cầu đó hoặc null. Backend vẫn từ chối mã không thuộc yêu cầu; không suy đoán hay sửa số điện thoại.
- Giữ cơ chế quota và một lần gọi nhà cung cấp cho mỗi yêu cầu; không tự gọi lại hay đổi model/key.

## Kiểm thử hồi quy

`node --test backend/test/ai-language.test.js backend/test/ai-reader.test.js backend/test/ai-normalize.test.js`

Kết quả: 133/133 đạt. Bao gồm câu dài, yêu cầu không có điện thoại, nhiều điện thoại mơ hồ, tham chiếu riêng từng yêu cầu, số tiền bị cắt và số tiền không rõ nghĩa.

## Kiểm tra Gemini thật

Gọi qua API đăng nhập của ứng dụng, dùng cấu hình hiện có và quota guard. Không lưu vận đơn.

| Mẫu | Số lượt | Kết quả |
| --- | --- | --- |
| Gửi cho An 2 áo tới 175 Ngõ Quỳnh Hà Nội, [số điện thoại thử nghiệm], nặng 500g, thu hộ giúp mình 1 triệu 2 | 3 | HTTP 200, DRAFT, COD 1.200.000 |
| Câu đầy đủ với thu hộ giúp mình 1tr2 | 1 | HTTP 200, DRAFT, COD 1.200.000 |
| Câu không dấu với thu ho giup minh 1 trieu 2 | 1 | HTTP 200, DRAFT, COD 1.200.000 |
| Đưa thu hộ giúp mình 1 triệu 2 lên đầu câu | 1 | HTTP 200, DRAFT, COD 1.200.000 |

Cả 6 lượt giữ đúng điện thoại người nhận, hàng hóa và khối lượng 0,5 kg. Thời gian đo tại máy: 958–3014 ms. Kết quả chi tiết cục bộ ở backend/.runtime/long-language-live.json (không đưa vào Git).

## Giới hạn

- Đây là kết quả của sáu mẫu kiểm tra, không bảo đảm nhà cung cấp luôn sẵn sàng hoặc mọi câu đều hiểu đúng.
- Địa chỉ chưa đủ quận/huyện vẫn cần người dùng xác nhận. Mẫu không dấu có thể cần xác nhận cả tỉnh.
- Số tiền đứng riêng không có ngữ cảnh thu hộ, số tiền gần đúng hoặc trái nhau vẫn cần xác nhận.
- Chưa suy luận theo lịch sử tin nhắn trước.
