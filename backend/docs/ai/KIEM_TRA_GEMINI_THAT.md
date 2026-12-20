# Kiểm tra Gemini thật — 20/12/2026

## Kết quả

- Khóa cấu hình trong `backend/.env` được Google chấp nhận (kiểm tra metadata HTTP 200).
- Model cũ `gemini-2.5-flash` trả 404 khi generateContent: không còn khả dụng cho người dùng mới. Đã đổi model cấu hình và mặc định sang `gemini-3.5-flash-lite`.
- Timeout 8 giây bị Google từ chối vì tối thiểu 10 giây. Đã đặt 30 giây, chặn cấu hình thấp hơn 10 giây.
- Làm rõ prompt: số lượng món hàng không phải số kiện, đoạn trích COD phải giữ nhãn “thu hộ”/“COD”. Giữ nguyên validator, không tự suy đoán tiền.
- Kiểm thử cuối trên Chromium qua Vite → API đăng nhập → API AI → Gemini thật: HTTP 200, trả DRAFT và điền form thành công, không có lỗi JavaScript.
- Mẫu thử nhận được: Nguyễn Văn An, số điện thoại mẫu, 175 Ngõ Quỳnh, tỉnh HN, 2 chiếc áo, 0,5 kg, COD 450.000 đồng.
- Quận/huyện chưa đủ căn cứ được yêu cầu nhập tay; không tự tạo mã quận.
- Không bấm Lưu vận đơn. Đã đối chiếu số bản ghi shipments trước/sau: không đổi.
- 91 kiểm thử reader/normalizer vẫn đạt sau khi sửa cấu hình và prompt.

## Máy phát triển đang chạy

- Giao diện Vite: http://127.0.0.1:4173 (đã thay máy chủ trang tĩnh để hỗ trợ proxy API).
- Backend: http://127.0.0.1:3300/api .
- PostgreSQL phát triển mới: 127.0.0.1:5433, DB `fami_ship`, dữ liệu tại `backend/.runtime/postgres/`.
- Vì máy chưa có PostgreSQL chạy ở cổng cấu hình, đã khởi tạo DB phát triển mới với dữ liệu demo. Không reset DB sẵn có.
- Đăng nhập thử: `shop.an` / `demo123`. Đây là tài khoản demo cục bộ, không dùng cho triển khai công khai.
- Các tiến trình chạy nền trong phiên Windows hiện tại; không được cài thành Windows Service. PostgreSQL dùng bộ binary phát triển tại thư mục tạm, nên khi dọn thư mục tạm/reboot cần khởi động hoặc cài PostgreSQL theo hướng dẫn backend; giữ nguyên thư mục dữ liệu.
- API key và JWT secret nằm trong `.env`, Git bỏ qua. Log/báo cáo chạy thử và dữ liệu DB nằm trong `.runtime/`, Git cũng bỏ qua.
- Không bật billing, mua credit, đổi API key hoặc bỏ qua cơ chế khóa quota.

## Giới hạn của kết luận

Đã xác minh luồng tạo bản nháp và điền form bằng Gemini thật, không phải bảo đảm mọi câu nhập đều trích xuất đúng. Người dùng luôn kiểm tra trước khi xác nhận tạo vận đơn. Trạng thái billing của dự án Google không thể suy ra từ khóa; thao tác kiểm thử không thay đổi billing.

Google công bố Free tier cho model đã chọn tại https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite .
