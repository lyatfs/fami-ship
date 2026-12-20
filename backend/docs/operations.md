# Cước, thời hạn giao và đối soát

## Nâng cấp database

Sau khi cập nhật mã, chạy `npm run db:migrate` trong `backend/` rồi khởi động lại API. Migration 012 bổ sung trường tính cước, thời gian giao, chỉ mục và bảng `payout_attempts`. Các vận đơn cũ giữ nguyên phí và không được tự động gán SLA. Lệnh `db:bootstrap` chỉ dành cho database mới. `npm test` tạo lại schema của database kiểm thử nên cần một `TEST_DATABASE_URL` riêng, có tên kết thúc bằng `_test`.

## Dịch vụ tiêu chuẩn

Các tham số dưới đây là ví dụ cho đồ án. Đổi trong `backend/.env` rồi khởi động lại API để áp dụng cho đơn mới. Mỗi đơn lưu bản sao cấu hình khi tạo.

| Biến | Giá trị mẫu | Ý nghĩa |
|---|---:|---|
| `FEE_LOCAL_VND` | 15000 | Đồng cho kg đầu, cùng tỉnh |
| `EXTRA_LOCAL_VND` | 3000 | Đồng cho mỗi kg tiếp theo, cùng tỉnh |
| `FEE_INTER_VND` | 25000 | Đồng cho kg đầu, khác tỉnh |
| `EXTRA_INTER_VND` | 5000 | Đồng cho mỗi kg tiếp theo, khác tỉnh |
| `VOLUME_DIVISOR` | 5000 | Số cm³ quy đổi thành 1 kg |
| `SLA_LOCAL_HOURS` | 24 | Hạn nội tỉnh theo giờ liên tục |
| `SLA_INTER_HOURS` | 72 | Hạn liên tỉnh theo giờ liên tục |

Với từng kiện, lấy số lớn hơn giữa cân nặng (kg) và dài × rộng × cao (cm) / hệ số, rồi làm tròn lên kg. Cộng số kg của các kiện. Cước bằng giá kg đầu cộng giá mỗi kg tiếp theo nhân với số kg vượt 1. Đơn liên tỉnh 1 kg, kích thước 20 × 20 × 20 cm tính thành 2 kg, cước 30.000 đồng. Kho cân lại được 3 kg thì cước thực tế là 35.000 đồng. Nếu Shop trả phí, đối soát trừ cước thực tế một lần.

Sau migration 014, Shop có thể gửi `receiveraddress` và `weight` tới `POST /api/shipments/quote`. Máy chủ lấy vùng gửi từ hồ sơ Shop, tạm tính cước theo khối lượng và trả về `zone`, `fee`, `billablekg` và `hours`. Khi tạo đơn hoặc sửa địa chỉ, máy chủ tự tính lại phí và hạn giao. Kích thước chưa đo được lưu là `NULL`.

Nhân viên kho nhập đủ ba chiều khi tiếp nhận hoặc vào **Tồn kho & phân loại → Nhập kích thước** sau khi nhận kiện. Kiểm tra cân nặng thực tế, nhập dài, rộng, cao theo cm rồi lưu. Hệ thống tính lại cước theo số đo thực và bảng giá tại thời điểm tạo đơn, giữ cước dự kiến để so sánh.

## Cách đọc Dashboard và Báo cáo

Chọn kỳ theo ngày tạo đơn, tính trọn ngày theo giờ Việt Nam. Mặc định lấy toàn bộ kỳ trong phạm vi tài khoản. Trạng thái, khoản thu và khoản chi là số hiện tại của các đơn được chọn. Đợt quyết toán liên quan được tính nguyên đợt một lần.

- **Giao thành công** bằng số đơn `DELIVERED` chia cho số đơn đã kết thúc với trạng thái `DELIVERED`, `RETURNED`, `LOST` hoặc `COMPLETED_MIXED`. Loại đơn hủy và đang xử lý.
- **Giao đúng hạn** bằng số đơn giao đủ trước hoặc đúng hạn chia cho số đơn giao đủ có cả hạn và thời điểm giao. Hạn tính từ lúc tạo, bao gồm ngày nghỉ. Sửa địa chỉ giữ nguyên mốc bắt đầu. Tỷ lệ hiển thị dấu gạch ngang khi mẫu số bằng 0.
- **Quá hạn** đếm các đơn đang xử lý có hạn trước thời điểm truy vấn.

Dashboard và báo cáo dùng truy vấn tổng hợp PostgreSQL. Dashboard hiển thị tối đa 100 công việc và 6 sự kiện gần nhất. `GET /api/workspace?limit=200` trả tối đa 250 vận đơn mỗi trang và `data.next`. Nếu có trang sau, truyền giá trị này qua `after`. Khách hàng API cần ghép chi tiết của chuyến, phiếu nộp và đợt đối soát trải qua nhiều trang. Chỉ trang đầu gửi danh mục. Có thể chọn `history=none`, `history=reviews`, `shipment=<mã>` hoặc `return=<mã>` để thu hẹp lịch sử. Giao diện danh sách ghép các trang trong phạm vi người dùng để tìm kiếm và xuất CSV. Dashboard và Báo cáo không cần tải các trang đó.

## Kiểm thử chuyển tiền mô phỏng

Chỉ chạy ở môi trường phát triển với `PAYOUT_PROVIDER=sandbox`. Ở `NODE_ENV=production` hoặc với tên nhà cung cấp khác, API từ chối chi. Không cần tài khoản ngân hàng hoặc khóa API. Không gửi tiền thật.

1. Kế toán lập đợt và gửi duyệt. Quản lý phê duyệt. Kế toán mở đợt, chọn **Mô phỏng chuyển khoản**. Máy chủ lấy số tiền và Shop từ bản ghi đã duyệt. Đợt không có tiền phải chi được tất toán với số tiền 0.
2. `PAYOUT_SANDBOX_RESULT=SUCCEEDED` trả kết quả thành công. Có thể đặt `FAILED` để thử lỗi hoặc `PENDING` để thử trường hợp chờ. Với `PENDING`, đặt thêm `PAYOUT_SANDBOX_LOOKUP_RESULT=SUCCEEDED` và khởi động lại API rồi chọn **Kiểm tra giao dịch** để xác minh lệnh cũ.
3. Mỗi lệnh có mã `SIM-…`. Lệnh thất bại giữ trạng thái đợt `APPROVED` và cho phép tạo lệnh mới. Lệnh chờ khóa thao tác chi lại và tranh chấp. Chỉ kết quả thành công khớp lệnh mới chuyển sang `PAID`. Lịch sử nằm trong `payout_attempts`.
4. Giao diện gửi `Idempotency-Key` khi nộp tiền và đối soát. Nếu mất phản hồi, gửi lại cùng nội dung trong cùng tab để dùng lại khóa. Một khóa kèm nội dung khác trả 409.

## Khi tích hợp ngân hàng thật

Thay bộ mô phỏng tại `src/modules/finance/payouts.js` bằng bộ kết nối do ngân hàng chỉ định. Hợp đồng hiện tại dùng `submit` và `lookup` với `reference`, `shopcode`, `amount`, `currency` và kết quả `status`. Cần ánh xạ Shop đến người thụ hưởng đã xác minh, lưu mã giao dịch của ngân hàng, xác thực kết quả theo đặc tả nhà cung cấp và đối chiếu trước khi ghi nhận thanh toán. Tách lệnh gọi mạng khỏi transaction, lưu lệnh chờ trước khi gửi, dùng mã tham chiếu chống trùng và tra cứu lại khi mất phản hồi. Không bật giao dịch thật bằng cách chỉ đổi biến môi trường.
