# Kết quả tích hợp AI
> Cập nhật 20/12/2026: đã cấu hình key riêng, khởi động môi trường phát triển và kiểm thử Gemini thật thành công. Xem [kết quả mới nhất](KIEM_TRA_GEMINI_THAT.md). Nội dung dưới đây ghi nhận giai đoạn tích hợp trước đó.


## Phạm vi đã hoàn thành

- [x] Đưa backend chính vào `backend/`, frontend hoạt động vào `dist/` tại gốc repository.
- [x] Giữ nghiệp vụ mới của `main` tại `ee4d3f4`; hợp nhất phần AI của Hiếu `c6f5df2` và Sáng `6d70b9c`.
- [x] Chuyển backend cũ của Sáng vào `backend/archive/sang-before-integration/`, không dùng trong runtime.
- [x] Ghép schema, reader, che điện thoại, kiểm tra đoạn trích, chuẩn hóa số tiền/đơn vị và dữ liệu mâu thuẫn.
- [x] API bản nháp kiểm tra xác thực, quyền Shop, trạng thái Shop, dữ liệu đầu vào và vùng phục vụ.
- [x] Quota chung PostgreSQL: hạn mức ngày, giới hạn ngắn hạn, hết credit, metadata thời điểm thử lại, nhập tay.
- [x] Không giữ transaction/kết nối trong lúc chờ Gemini; timeout HTTP không giải phóng lời gọi còn chạy.
- [x] Bổ sung migration 013, giữ nguyên workspace nghiệp vụ, thêm endpoint trạng thái AI.
- [x] Pet gọi API thật bằng phiên đăng nhập backend; trạng thái chờ/lỗi, nút nhập tay và kiểm tra hạn mức.
- [x] Giữ nguyên trường người dùng đã sửa; bảo vệ cặp tỉnh/quận và địa chỉ; không tự tạo đơn.
- [x] Xác nhận vận đơn lưu PostgreSQL qua idempotency, kiểm lại quyền khi replay, giữ tính phí và tracking.
- [x] Khóa/API key không đưa vào frontend, không có chức năng mua/nạp/nâng cấp hay đổi provider để né quota.

## Bằng chứng kiểm thử

- Backend toàn bộ: **229/229 đạt** trên PostgreSQL 16 tách biệt, trước bổ sung một ca chống hạ mức khóa quota bởi phản hồi trễ.
- Kiểm thử tập trung cuối: **13/13 đạt** (8 quota + 5 reader), bao gồm ca phản hồi trễ mới. Tổng số test backend hiện là 230.
- Frontend/nghiệp vụ: **71/71 đạt**.
- `npm run build`: đạt.
- `npm run test:ai-ui`: đạt trên Chromium headless và PostgreSQL thật với provider giả lập, không gọi Google. Luồng: login Shop → gửi câu mô tả → nhận draft → sửa COD → nhận draft lần nữa nhưng giữ COD đã sửa → xác nhận/lưu → tải lại → khóa quota ngày qua reload → nhập tay → hết thời gian khóa → gửi lại → khóa credit → đăng nhập Quản lý không hiện pet.
- Ảnh thực tế: `tests/evidence/ai-desktop.png`, `tests/evidence/ai-mobile.png`.
- Hai DB kiểm thử tách biệt với mọi DB dự án; không migrate/reset dữ liệu sản xuất.

## Cần cấu hình khi chạy thật

- Cài PostgreSQL và đặt `DATABASE_URL`, `JWT_SECRET` trong `backend/.env`.
- Chạy `npm run db:migrate` trong backend đang trỏ tới DB muốn sử dụng.
- Đặt `AI_SHIPMENT_ENABLED=true`, `AI_PROVIDER=gemini`, `GEMINI_API_KEY` và model được cấp quyền. Phiên này không lưu lại khóa đã xuất hiện trong hội thoại.
- Giữ dự án Google ở Free tier/không bật billing nếu yêu cầu tuyệt đối không phát sinh phí; ứng dụng không thể tự xác nhận billing từ API key.
- Kiểm thử bằng tài khoản Shop thật và Gemini thật sau khi cấu hình. Chưa xác minh key/model/quota của dự án Google bằng một lời gọi thực tế.
- Khi đã xác minh nhà cung cấp cấp lại credit nhưng không cung cấp giờ restock, quản trị hạ tầng xử lý block; người dùng không có nút mở khóa/mua thêm.

Chưa commit hoặc push các thay đổi tích hợp. Các thay đổi có sẵn của người dùng (README, xóa ZIP, handoff và pet ở bản demo cũ) được giữ lại.
