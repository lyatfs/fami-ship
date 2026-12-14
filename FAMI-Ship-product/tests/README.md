# Harness kiểm thử phần Sáng

Chạy từ thư mục `FAMI-Ship-product` với Node.js:

```powershell
node tests/run.mjs
node tests/run.mjs --browser
```

Lệnh thứ nhất chạy logic và hồi quy. Lệnh thứ hai thêm Chrome headless, HTTP server localhost trên cổng ngẫu nhiên và profile trình duyệt tạm riêng; không sửa dữ liệu trình duyệt đang dùng. Có thể đặt `CHROME_PATH` để đổi đường dẫn trình duyệt. Trên môi trường Codex hiện tại, Chrome/Edge bị crash trong sandbox; lượt chạy thành công dùng quyền chạy tiến trình ngoài sandbox.

Mỗi lượt lưu log và JSON có thời điểm trong `tests/evidence`; `latest-summary.json` trỏ tới kết quả mới nhất. Nếu bất kỳ suite nào lỗi, lệnh trả exit code khác 0. Runner không tự sửa code hoặc tự bỏ qua test lỗi; thay đổi phải được đối chiếu yêu cầu trước khi chạy lại.

## Kết quả lượt hoàn thiện

- 32 mục Node test đạt: 16 ca giao/COD, 12 ca hoàn/sự cố, 2 ca tiếp nhận kho tích hợp nội bộ, cùng 2 bộ hồi quy cũ (mỗi bộ có nhiều assertion).
- 17 ca Chrome đạt: tra cứu công khai, màn hình theo vai trò, bàn giao → giao thành công → outbox, lỗi lưu trữ, xác nhận mất kiện đúng vai trò và chiều rộng mobile.
- Không có exception JavaScript chưa xử lý trong lượt Chrome. Ảnh cuối: `evidence/shipper-mobile.png`.

## Lỗi phát hiện và xử lý

| Lỗi | Sửa và ca hồi quy |
| --- | --- |
| Test cũ bỏ bước bàn giao, kỳ vọng CODTransaction trực tiếp và ngày/mã seed cũ | Giữ điều kiện mới: bàn giao trước giao, sự kiện sang Hùng, mã theo ngày thực tế. Cập nhật tổng dashboard theo seed; giữ các assertion tài chính. |
| Dùng lại khóa yêu cầu bằng tài khoản khác | Kiểm tra vai trò trước cache và gắn khóa với người dùng; ca idempotency trong delivery suite. |
| Chấp nhận thời điểm giao/thu không hợp lệ | Xác thực thời gian trước lưu; ca collection and delivery times. |
| Dữ liệu tiền thu trước đó không hợp lệ | Kiểm tra các khoản thu trước khi tính tổng; ca rollback khi khoản thu trước không hợp lệ. |
| Hủy hoàn bị chặn bởi chuyến chiều đi lịch sử | Chỉ xét chuyến hoàn liên kết với yêu cầu; ca cancel approved return. |
| Đường tiếp nhận kho trên UI không ghi người/thời điểm nhận lại kiện thất bại | Ghi đủ thông tin trên nhiệm vụ ở cả nhận khớp và xử lý sai lệch; hai ca sang-integration. |
| Tra cứu sai sau một lần tra cứu đúng vẫn hiển thị kết quả cũ | Xóa kết quả cũ khi tra cứu thất bại; ca browser public lookup. |
| localStorage báo lỗi nhưng bộ nhớ đã đổi trạng thái | Chỉ thay state sau khi lưu thành công; ca browser failed storage write. |
| Thiếu thao tác quản lý xác nhận thất lạc | Bổ sung confirmLostParcel, tracking LOST, nút và modal theo vai trò; ca domain và browser. |

Một lỗi trong chính harness UI cũng được sửa: selector `name=description` khớp meta tag; nay giới hạn vào `#modal-form`.

## Ánh xạ BR-GH

| Quy tắc | Ca/bộ kiểm tra |
| --- | --- |
| 01, 03, 04 | assignment requires confirmed destination receipt and matching shipper |
| 02, 17 | blocking incident and approved return; BR-GH-17 blocking incident prevents delivery |
| 05 | handover is warehouse owned; browser warehouse handover |
| 06 | successful COD delivery, retries, cancel/reassign history, core keeps full history |
| 07, 08, 09 | invalid success/amount/collection, partial failed collection, COD zero, core flow regression |
| 10 | partial failed delivery, warehouse receipt UI path, receipt mismatch |
| 11 | retry limit blocks fourth assignment |
| 12, 13 | return approval role/receipt, rejection leaves parcel unchanged |
| 14 | warehouse return milestones and handover |
| 15 | cancel approved return ignores historical outbound trip |
| 16 | incident scope/transition/resolution/history; core keeps full history |
| 18 | invalid parcel transition; core rollback; tracking assertions |
| 19 | completion outbox, zero COD, two-parcel shipment, split collections, idempotent retry |

Đây là kiểm thử logic trong tiến trình và bản web tĩnh. Chưa kiểm chứng HTTP API/xác thực backend, migration PostgreSQL, rollback/giao dịch DB thực, gửi đồng thời vào DB, dispatcher/inbox thật hoặc kết nối dịch vụ Hiếu/Hùng. Các ca gọi adapter kho hoặc kiểm tra outbox cục bộ không thay thế kiểm thử tích hợp đó. Không có số đo hiệu năng hay chứng nhận tương thích mọi thiết bị.
