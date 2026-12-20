# Bàn giao tích hợp AI: Sáng → Hiếu

Đây là hợp đồng đề xuất theo tài liệu thiết kế; chưa có xác nhận trực tiếp của Hiếu.

## Điểm gọi

Import createShipmentReader từ backend/src/modules/ai/reader.js. Sau khi nạp cấu hình, tạo readShipment = createShipmentReader() một lần; gọi await readShipment(text, signal) sau xác thực và kiểm hạn mức.

Đầu vào: text là chuỗi tiếng Việt 1–1000 ký tự; signal là AbortSignal tùy chọn.
Đầu ra: { status, fields, provinceText, districtText, issues }. status gồm DRAFT, SPLIT_REQUIRED, UNSUPPORTED. fields bỏ các trường chưa xác định; tiền là số nguyên VND, weight là kg, điện thoại là chuỗi. provinceText/districtText là tên gốc, chưa có mã vùng.

## Phần Sáng đã bổ sung

schema.js: schema chặt và prompt. extractor.js: SDK Gemini, kiểm JSON/trích đoạn và quota lưu trên đĩa bền vững. phones.js: che/khôi phục theo bảng riêng từng yêu cầu. normalize.js: chuẩn hóa có kiểm tra tiền, cân nặng, kích thước, phân loại yêu cầu. reader.js: nối pipeline; cho phép truyền extract giả để kiểm thử.

## Việc Hiếu ghép

- Backend ESM cần zod, @google/genai, awesome-phonenumber. Đồng bộ package.json và lockfile theo phiên bản đã thử trong demo; không chép đè manifest của backend thật.
- Nạp GEMINI_API_KEY, AI_MODEL, AI_TIMEOUT_MS ở server. Không ghi khóa vào Git hoặc log.
- POST /api/ai/shipment-draft nhận duy nhất { text }; kiểm phiên, vai trò SHOP, shop đang hoạt động và rate limit trước gọi reader.
- Tra tỉnh/khu vực từ danh mục đang hoạt động; bổ sung deliveryaddress từ receiveraddress đã kiểm tra. Bọc kết quả trong { data: { version: 1, status, fields, issues } }.
- Không ghi vận đơn ở route bản nháp. POST /api/shipments kiểm lại quyền/dữ liệu, transaction và idempotency khi shop xác nhận.
- INVALID_PHONE_REF/CHECK_PHONE_MANUALLY: yêu cầu nhập tay; AI_INVALID_OUTPUT/UNSUPPORTED_FRAGMENT/AI_NO_USABLE_OUTPUT: lỗi 502 an toàn. Timeout: 504; hủy yêu cầu không báo thành lỗi hệ thống. Không trả lỗi SDK thô.
- AI_QUOTA_EXHAUSTED/AI_CREDITS_EXHAUSTED: báo AI tạm khóa, giữ nhập tay; AI_RATE_LIMITED: báo chờ. Không có mua credits, tự nạp hay chuyển key trả phí.
- Quota guard đã lưu trạng thái và khóa đồng thời trên đĩa một máy chủ. Cấu hình AI_QUOTA_STATE_PATH tuyệt đối trên ổ bền vững dùng chung cho mọi worker của cùng project. HTTP 429 chung chỉ tạo thời gian chờ 60 giây; chi tiết quota ngày có cấu trúc mới khóa tới midnight Pacific.

## Giới hạn và nghiệm thu

Repo hiện là prototype frontend, chưa có Express/auth/PostgreSQL thật. Module có thể ghép vào backend ESM của Hiếu, chưa phải một server đang chạy. Bộ che điện thoại có thể từ chối chuỗi số dài không rõ vai trò để chuyển nhập tay; không bảo đảm che toàn bộ thông tin cá nhân. Chuẩn hóa dùng mẫu bảo thủ, câu ngoài mẫu để shop nhập; cần kiểm bộ câu tiếng Việt trước phát hành.

Chạy T03–T10, ca nhiều người nhận/kiện, JSON sai, số điện thoại giả, hủy/timeout và quota trước nghiệm thu. Bộ mẫu 10/10 trước đây không chứng minh các module mới đã đạt. Chỉ dùng dữ liệu hư cấu khi gọi Gemini thật.
## Bổ sung quota đã triển khai

- quota.js cung cấp createQuotaGuard và quotaHttpResponse. Extractor gọi guard trước mỗi request; không tự retry, không đổi key/model khi hết quota, không có chức năng mua/nạp credits.
- AI_QUOTA_STATE_PATH bắt buộc; không đặt trong thư mục public hoặc ổ tạm của container. File chỉ chứa version, mã trạng thái và retryAt; không chứa key, câu nhập hay kết quả AI.
- getGeminiQuotaState là hàm async. Route có xác thực dùng quotaHttpResponse(error) để lấy { status, body }; UI đọc error.message/retryAt/manualEntryAllowed, khóa nút AI trong thời gian chờ và giữ nhập tay. Route/UI hiện chưa được ghép vì repo chưa có server.
- 402 khóa vô thời hạn, không tự mở và không cung cấp endpoint reset cho người dùng. Credits trả trước không có lịch tự restock. Khi có bằng chứng provider đã cấp lại quota/credits, người vận hành dừng các worker rồi xử lý trạng thái; không xóa file để thử vượt quota.
- Khóa .lock còn sau crash khiến hệ thống dừng gọi AI. Người vận hành phải xác nhận không còn worker sử dụng khóa rồi mới xóa khóa mồ côi. Không tự xóa theo timeout vì có thể phá khóa của worker đang chạy.
- Phạm vi hỗ trợ: một host, ổ đĩa local bền vững. Nhiều host/container độc lập cần thay adapter lưu trữ bằng DB/Redis với cơ chế đồng bộ phù hợp; không dùng mỗi host một bản file.
- Cần chủ tài khoản xác nhận project vẫn Free Tier và chưa bật billing/auto-reload. Code không có quyền xác minh hoặc sửa Google Billing; chưa thay đổi cấu hình tài khoản Google. Khóa API thật chưa được lưu; .env.example chỉ có tên biến, .gitignore loại secret và thư mục var.
- Đã chạy node --test backend/test/ai-quota.test.mjs: 6/6 đạt, dùng dữ liệu giả, không gọi Gemini. Kiểm tra: giữ khóa qua instance mới, reset mùa hè/mùa đông, 429 tạm thời, hai worker đồng thời, state hỏng/lock mồ côi và phản hồi HTTP không lộ lỗi provider. Chưa kiểm thử triển khai server/UI thật hoặc Google Billing.

## Kết quả bàn giao mới nhất

Đã chạy 86/86 bài kiểm thử module và quota bằng phản hồi giả. Xem [báo cáo và phần Hùng cần ghép](docs/ai/KET_QUA_KIEM_THU_VA_BAN_GIAO.md) và [60 câu phát triển](docs/ai/development-cases.json). Kết quả này thay thế trạng thái kiểm thử module ở các mục cũ; chưa phải nghiệm thu Gemini thật hoặc API/UI.

## Cập nhật module bổ sung

Bộ kiểm thử mới nhất: 107/107 đạt. Chạy thêm test/ai-process.test.mjs để kiểm persist qua tiến trình và crash. Đã có createFakeExtractor(fixtures) trong fake-extractor.js; mỗi fixture là {maskedText, extraction}, extraction theo schema đầy đủ. Hàm giả từ chối input chưa đăng ký và không gọi Google; chỉ dùng qua dependency injection khi phát triển/test, không làm fallback cho lỗi Gemini trong môi trường thật.

normalize.js đã hỗ trợ các nhãn không dấu, phát hiện số kiện viết chữ và mâu thuẫn bổ sung. Khi câu chứa nhãn người gửi/điện thoại shop, bộ chuẩn hóa chọn bỏ trống số nhận để tránh gán sai; đây là giới hạn bảo thủ cần kiểm với bộ câu của nhóm.

quota.status() đã phản ánh file lock. Lỗi file trạng thái sai cấu trúc chặn lời gọi. Việc xử lý lock mồ côi vẫn cần người vận hành xác minh tiến trình đã dừng.
