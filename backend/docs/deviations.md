# Trạng thái triển khai backend

Giao diện Vite đọc dữ liệu đã giới hạn theo tài khoản qua `GET /api/workspace`. Các thao tác nghiệp vụ của giao diện gọi API và ghi vào PostgreSQL trong transaction; bộ dữ liệu demo trong `dist/core.js` chỉ còn phục vụ kiểm thử độc lập. `db:bootstrap` tạo duy nhất tài khoản admin cùng danh mục vai trò/trạng thái; Shop, kho, vùng, tuyến, phương tiện và tài khoản nghiệp vụ được tạo trong giao diện.

## Khác tài liệu thiết kế

- Phiếu tiếp nhận cho phép không có `pickuptaskcode` lẫn `tripcode` đối với kiện giao thất bại nhận lại tại kho. Tiếp nhận từ nhiệm vụ lấy hoặc chuyến yêu cầu chọn đúng một nguồn.
- `return_handovers` lưu phiếu `PENDING` trước khi xác nhận thực tế. Yêu cầu hoàn chỉ thành `COMPLETED` khi phiếu được xác nhận.
- Vùng phục vụ có thể gắn mã quận/huyện; một vùng không gắn quận/huyện bao phủ cả tỉnh. `user_service_areas` lưu mã vùng, còn `user.areas` trong API trả về mã tỉnh để kiểm tra phạm vi.
- `status_transitions` là danh mục tham chiếu. Quy tắc chuyển bước được kiểm trong từng service. Các giao dịch ghi audit log.
- Nộp tiền COD qua giao diện tạo một phiếu cho một giao dịch COD; bảng chi tiết hỗ trợ nhiều giao dịch để mở rộng sau.

## Giới hạn cần cấu hình khi triển khai rộng

- `GET /api/workspace`, Dashboard và Báo cáo dựng snapshot toàn DB trên máy chủ rồi lọc theo phạm vi. Cần phân trang và chuyển lọc xuống SQL khi dữ liệu tăng lên vài nghìn kiện.
- Công thức cước, phí dịch vụ, SLA và KPI chưa được chốt. Hệ thống lưu các khoản phí được nhập và ghi nhận quyết toán, chưa tính cước tự động hay thực hiện chuyển tiền qua ngân hàng.
- Môi trường production cần HTTPS, nơi lưu secret, backup PostgreSQL, giám sát và triển khai API/Vite sau reverse proxy. Các lệnh Docker trong README dành cho máy phát triển.
