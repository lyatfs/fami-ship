# Sáng: backlog code và harness kiểm thử

Trạng thái: đã build và chạy vòng kiểm thử–sửa lỗi cho bản demo; lượt cuối đạt 32 mục logic/hồi quy và 17 ca Chrome. Xem `tests/README.md` và `tests/evidence/latest-summary.json`. Backend/CSDL và dịch vụ Hiếu/Hùng thực chưa được tích hợp. Căn cứ: `D:\Phân tích thiết kế hệ thống\filemd.md`, các tài liệu trong `check`, và `D:\Download\quy_tac_ghi_nhan_cod.md` Hùng gửi. Quy tắc trong file Hùng về ngoại lệ thu thiếu và cấu trúc sự kiện là đề xuất, cần chốt trước khi coi là hợp đồng tích hợp.

Code hiện có: `dist/sang-delivery.js` (S02–S06), `dist/sang-returns-incidents.js` (S07–S09), `dist/sang-status.js` (chuyển trạng thái), `dist/app.js` (UI), `dist/data.js` (seed), `schema/sang.postgresql.sql` (bản nháp DDL S01). `dist/core.js` gọi hai module. S00/S01 mới ở mức hợp đồng và bản nháp schema; cần ghép backend, CSDL, xác thực và outbox dispatcher với Hồng Anh/Hùng/Hiếu để hoàn thành tích hợp thật. S11 có seed, test tự động, log kết quả và ảnh mobile; chưa có minh chứng tích hợp backend thật.

## Phạm vi và bàn giao

Sáng sở hữu `DeliveryTask`, `DeliveryAttempt`, `ReturnRequest`, `Incident`; phụ trách điều phối giao, kết quả từng lần giao, giao lại, tạo/duyệt yêu cầu hoàn, sự cố và theo dõi. Hiếu sở hữu xác nhận kho, bàn giao kiện cho Shipper, vận chuyển và bàn giao hoàn. Hùng sở hữu `CODTransaction`, xác thực/phân quyền và xử lý sự kiện COD. Dữ liệu `Parcel`, `Shipment`, `TrackingEvent`, `StatusTransition` và giao dịch CSDL là phần dùng chung.

## Backlog theo thứ tự phụ thuộc

| ID | Task code | FR-GH | Tiêu chí hoàn thành |
| --- | --- | --- | --- |
| S00 | Hợp đồng module, API, lỗi, đồng hồ, định danh, quyền và trạng thái | 01–19 | Cùng mã/trạng thái với dữ liệu chung; lệnh ghi có `Idempotency-Key`; có điểm nhận sự kiện từ Hiếu và outbox gửi Hùng. |
| S01 | Bảng và repository của Sáng | 03–18 | Bốn bảng có PK/FK/index; một nhiệm vụ giao hoạt động và một yêu cầu hoàn còn hiệu lực trên mỗi kiện; lần giao cũ không bị ghi đè. |
| S02 | Kiện đủ điều kiện và gợi ý Shipper | 01–02 | Kiện ở kho đích đã xác nhận; không có sự cố chặn/hoàn hiệu lực; Shipper đúng khu vực, kho, còn hoạt động. |
| S03 | Tạo, hủy, đổi phân công và bắt đầu giao | 03–05 | Không tạo nhiệm vụ trùng; đổi người trước nhận bằng hủy rồi tạo mới; chỉ `OUT_FOR_DELIVERY` sau xác nhận bàn giao thực tế từ Hiếu. |
| S04 | Kết quả từng lần giao và tiền thực thu | 06–08 | `SUCCESS` cần bằng chứng và COD đủ theo vận đơn; `FAILED` cần lý do; mỗi lần có `DeliveryAttempt` mới; số tiền thực thu không bị mất khi thất bại. |
| S05 | Tổng hợp vận đơn và `DELIVERY_COMPLETED` | 09 | Chỉ khi mọi kiện `DELIVERED`; COD bằng 0 vẫn phát sự kiện nhưng Hùng không tạo giao dịch COD; outbox một sự kiện/vận đơn và retry giữ `eventId`. |
| S06 | Nhận xác nhận trả kho và giao lại | 10–11 | Chỉ tạo nhiệm vụ mới sau xác nhận kho của Hiếu; tối đa 3 lần giao tổng cộng trong demo, giá trị cấu hình được. |
| S07 | Tạo, duyệt, từ chối, hủy yêu cầu hoàn | 12–14 | Chỉ Quản lý duyệt; kiện phải về kho đích trước duyệt; dừng giao chiều đi; hủy trước khi chuyến hoàn xuất phát. |
| S08 | Theo dõi hoàn từ Hiếu | 15 | Không có thao tác Sáng tự hoàn tất; chỉ `ReturnHandover=CONFIRMED` mới dẫn tới `COMPLETED/RETURNED`. |
| S09 | Mở, phân công, xử lý và đóng sự cố | 16–18 | Sự cố chặn ngăn giao/chuyển tiếp; có người/thời điểm/kết quả xử lý; lịch sử không bị xóa. |
| S10 | Giao diện trong frontend chung và tracking | 01–19 | Danh sách/chi tiết nhiệm vụ, phân công, nhập kết quả, giao lại, yêu cầu hoàn, sự cố, hành trình; đúng vai trò và thông báo lỗi. |
| S11 | Dữ liệu mẫu, kiểm thử, minh chứng | 01–19 | Ít nhất 20 nhiệm vụ giao liên kết dữ liệu chung; ít nhất 10 ca theo phân công; mỗi BR-GH-01…19 có ca kiểm tra và kết quả thực chạy. |

## Logic COD đã bổ sung vào S04–S05

| Tình huống | Luồng Sáng | Sự kiện sang Hùng |
| --- | --- | --- |
| Chưa giao đủ kiện | Lưu từng lần giao hợp lệ, giữ lịch sử và số thực thu. | Chưa phát `DELIVERY_COMPLETED`. |
| Giao đủ, COD = 0 | Cho `SUCCESS` khi có bằng chứng. | Phát một lần với phải thu/thực thu = 0; Hùng không tạo `CODTransaction`. |
| Giao đủ, COD > 0 và thu đủ | Cho `SUCCESS` khi có bằng chứng và tổng thực thu cấp vận đơn bằng phải thu. | Phát một lần với số tổng và chứng từ thu. |
| Thu thiếu hoặc chưa thu, COD > 0 | Không xác nhận `SUCCESS/DELIVERED`. Nếu giao thất bại, lưu `FAILED` kèm lý do và số tiền đã thực nhận; trả kiện về kho. | Chưa phát `DELIVERY_COMPLETED`; khoản đã thu một phần cần luồng đối soát riêng với Hùng. |
| Thu âm, thu vượt COD hoặc COD = 0 nhưng có thu | Từ chối hoặc báo sai lệch để rà nguồn; không tự ghi giao thành công. | Không phát sự kiện hoàn tất từ dữ liệu sai lệch. |

Không triển khai ngoại lệ `SUCCESS` khi COD thu thiếu, trạng thái chờ mới hoặc chức năng thu bù trước khi nhóm chốt quy tắc.

### Hợp đồng sự kiện cần thống nhất với Hùng

`DELIVERY_COMPLETED` có `eventId` ổn định khi gửi lại, `schemaVersion`, `occurredAt`, `shipmentCode`, `codAmountRequired`, `amountCollected` (tổng cấp vận đơn). Đề xuất thêm `collections[]`, mỗi phần tử gồm `deliveryTaskCode`, `deliveryAttemptCode`, `shipperUserCode`, `amountCollected`, `collectionMethod`, `collectedAt`. Tổng `collections[].amountCollected` bằng `amountCollected`; mọi lần giao phải thuộc vận đơn. Với demo một lần thu, mảng chỉ có một phần tử, là lần **thực sự thu tiền**, không mặc định lần giao kiện cuối. Hùng cần xác nhận schema và khóa duy nhất của `CODTransaction` cho trường hợp nhiều lần thu.

Outbox ghi cùng giao dịch với lần giao, nhiệm vụ, kiện và tracking; dispatcher gửi sau commit. Gửi lại cùng `eventId` và cùng nội dung trả kết quả cũ; cùng vận đơn nhưng số tiền khác phải báo xung đột, không âm thầm cập nhật tiền.

## Harness kiểm thử toàn bộ phần Sáng

Đề xuất bố trí `tests/sang/{fixtures,unit,api,integration,ui,evidence}`. Fixture có đồng hồ cố định, dữ liệu sạch theo từng ca, vận đơn một/hai kiện, COD 0/dương, Shipper đúng/sai vùng, sự cố chặn/không chặn, xác nhận kho và hoàn từ Hiếu. Mỗi ca ghi mã BR/FR, tiền điều kiện, lệnh, kết quả mong đợi, kết quả thực tế và ảnh/minh chứng khi cần.

| Suite | Ca kiểm tra tối thiểu |
| --- | --- |
| `eligibility-assignment` | Kho đích xác nhận/chưa xác nhận; đúng/sai vùng hoặc kho; tài khoản hết hiệu lực; nhiệm vụ trùng; sự cố chặn; hoàn đã duyệt; đổi người trước/sau nhận kiện. |
| `attempt-cod` | Có/thiếu bằng chứng; có/thiếu lý do; sai Shipper; COD 0; thu đủ; thu thiếu đã nhận tiền; chưa thu; thu âm/vượt; không mất số thực thu khi `FAILED`. |
| `completion-event` | Một kiện; nhiều kiện chưa giao đủ; nhiều kiện thu một lần ở kiện đầu; nhiều lần thu; tổng tiền khớp; gửi lại cùng sự kiện; gửi đồng thời; cùng vận đơn nhưng tiền khác; rollback không phát sự kiện. |
| `redelivery` | Chưa có xác nhận trả kho; đã trả kho; lần giao thứ 3; vượt ngưỡng; giữ tất cả `DeliveryAttempt` cũ. |
| `returns` | Tạo, duyệt sai vai trò, duyệt trước khi kho nhận, từ chối, hủy trước/sau xuất phát, bàn giao `REJECTED/CONFIRMED`. |
| `incidents-tracking` | Mở/giải quyết/đóng; thiếu dữ liệu bắt buộc; cờ chặn; nghi mất kiện; thứ tự tracking; chỉ lộ mốc công khai. |
| `ui-scope` | Ít nhất sáu nhóm màn hình; trạng thái rỗng/lỗi; đúng quyền và phạm vi; backend vẫn từ chối thao tác trái quyền. |

Lệnh chạy: `node tests/run.mjs --browser`. Ca unit và UI đã chạy được ghi PASS đúng phạm vi; API, DB và tích hợp Hiếu/Hùng thật vẫn CHƯA KIỂM CHỨNG. Test mã vận đơn mới kiểm tra định dạng và tính duy nhất, không còn cố định ngày 08/12. Bộ test dashboard đã cập nhật tổng seed, giữ kiểm tra số tiền.

## Điểm còn chờ chốt

1. Hùng: cơ chế giữ/hoàn/nộp khoản COD đã thu một phần trên lần giao `FAILED`; schema `collections[]` và xử lý nhiều lần thu; quy tắc xung đột/khóa duy nhất.
2. Hiếu: payload và phiên bản xác nhận bàn giao cho Shipper, trả kho, mốc chuyến hoàn và `ReturnHandover`.
3. Nhóm: giới hạn 3 lần giao là cấu hình demo hay chính sách cuối; ngưỡng tải Shipper; quyền đóng/bỏ chặn sự cố.
