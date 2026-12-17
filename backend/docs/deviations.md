# Điểm khác với `core.js` và tài liệu thiết kế

Backend theo `dist/core.js` (thư mục gốc) (nhánh `main`) để frontend nối vào không vỡ. Các điểm dưới đây là chỗ backend cố ý khác, kèm lý do.

## Khác tài liệu thiết kế

1. **Phiếu nhận kho cho phép cả hai nguồn trống.** Tài liệu (chương 6.2) yêu cầu đúng một trong `pickuptaskcode`/`tripcode`. Demo ghi phiếu nhận lại sau giao thất bại và phiếu nhận hàng hoàn không có nguồn, nên CHECK chỉ cấm có cả hai: `NOT (pickuptaskcode IS NOT NULL AND tripcode IS NOT NULL)`.
2. **Tên cột của chuyến theo app**: `scheduleddeparture`, `scheduledarrival`, `actualdeparture`, `actualarrival` thay cho `scheduleddeparturetime`… của Phụ lục A.
3. **Mã vùng phục vụ là mã tỉnh** (`HN`, `DN`, `HCM`, `CT`) vì app lưu `areas` theo tỉnh.
4. **Nộp tiền một COD mỗi phiếu** như `createCash` của app. Tài liệu API cho phép một phiếu gồm nhiều COD; bảng `cash_handover_details` đã hỗ trợ nếu cần mở rộng.
5. **Quyền xem phân hệ lưu bằng `role_permissions`** với mã `page:<tên trang>`. Tắt một trang là xoá dòng; ma trận gốc `PAGE_ACCESS` vẫn là giới hạn trên.
6. **StatusTransition là danh mục tham chiếu.** Quy tắc chuyển trạng thái được kiểm trong từng service (giống `core.js`); bảng `status_transitions` được nạp để tra cứu và báo cáo. Chưa có chuyển sang `LOST` và hủy yêu cầu hoàn vì app chưa có thao tác tương ứng.

## Chặt hơn `core.js`

7. **Không cho thu vượt COD.** Giao thành công mà tổng tiền đã thu vượt `codamount` → 422 "Tiền thực thu vượt số COD phải thu." (tài liệu ERD có CHECK `amountcollected <= amountrequired`).
8. **Mã lỗi HTTP tách rõ**: sai vai trò 403, ngoài phạm vi 404, sai trạng thái 409, dữ liệu sai 422. `core.js` dùng chung một loại lỗi.
9. **Xử lý sai lệch phiếu nhận** chỉ áp dụng cho phiếu chưa khớp (409 nếu đã `MATCHED`), và xác nhận lại bàn giao lấy hàng khi phiếu đến từ nhiệm vụ lấy.
10. **Gán kiện vào chuyến** yêu cầu Điều phối phụ trách kho xuất của tuyến.
11. **Đổi vai trò, đổi phạm vi hoặc khóa tài khoản** thu hồi mọi phiên của người đó (theo ma trận quyền: "kiểm tra thu hồi phiên khi vô hiệu tài khoản hoặc thay đổi quyền").

## Bổ sung so với `core.js`

12. **Điều phối thấy vận đơn mới tạo.** Kiện mới chưa có kho (`currentfacilitycode` trống) nên `inScope` của app không cho Điều phối thấy. Backend cho Điều phối thấy kiện chưa có kho nếu tỉnh lấy hàng thuộc khu vực của họ.
13. **Phân công lấy hàng đặt kho hiện tại của kiện bằng kho nguồn** (nếu đang trống), khớp dữ liệu mẫu nơi kiện `PICKUP_ASSIGNED` thuộc HN01.
14. **Nhân viên kho thấy yêu cầu hoàn đang về kho nhận hoàn của mình**, kể cả khi kiện còn ở kho khác.
15. **Nhận lại kiện giao thất bại** ghi `returnedtofacilityat`/`returnedtofacilitybyusercode` lên nhiệm vụ giao thất bại.
16. **Chống gửi trùng** bằng header `Idempotency-Key` (1–128 ký tự) cho `createCash`, `confirmCash`, `createSettlement`, `approveSettlement`. Khóa được giữ và lưu kết quả trong cùng giao dịch với thao tác, nên hai yêu cầu đồng thời cùng khóa chỉ ghi một lần.
17. **Mỗi thay đổi trạng thái kiện tự tổng hợp lại `shipmentstatus`** và ghi một sự kiện `eventscope = 'SHIPMENT'` khi giá trị đổi.
18. **Sinh mã không bị kẹt ở 999.** `core.js` lấy 3 chữ số cuối nên sau `TE999` sẽ sinh trùng. Backend lấy toàn bộ số chạy sau phần ngày (`VD`/`K` mang `yyyymmdd`), tối thiểu 3 chữ số. Mã theo dõi mới vì thế nối tiếp số lớn nhất trong dữ liệu mẫu (`TE02204` → `TE2205`).
19. **Lý do giao thất bại không hiện ở tra cứu công khai.** Sự kiện công khai chỉ ghi "Giao không thành công"; lý do chi tiết nằm trong `delivery_attempts`.

## Giới hạn đã biết

- **Dashboard và báo cáo tổng hợp** nạp toàn bộ dữ liệu rồi lọc trong bộ nhớ (chuyển nguyên logic từ frontend). Ổn với dữ liệu demo; vài nghìn kiện trở lên cần chuyển lọc phạm vi xuống SQL.
- **Xung đột khóa (deadlock) giữa các thao tác đồng thời** trả 409 "Dữ liệu đang được cập nhật, vui lòng thử lại." thay vì 500; client nên thử lại.
