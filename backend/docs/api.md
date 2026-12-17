# FAMI Ship API

Tiền tố `/api`. Thân yêu cầu và phản hồi là JSON; tên trường giữ đúng tên trong app (`shipmentcode`, `parcelstatus`…). Tiền là số nguyên đồng, thời điểm là chuỗi ISO.

## Quy ước

- **Xác thực:** `Authorization: Bearer <token>` lấy từ `POST /api/auth/login`. Mọi endpoint cần đăng nhập trừ `login`, `logout`, `health` và tra cứu công khai.
- **Thành công:** `{ "data": ..., "message": "..." }`. Danh sách: `{ "data": [...], "page", "pageSize", "total" }`.
- **Lỗi:** `{ "error": { "code", "message", "traceId" } }`. `401` chưa đăng nhập/phiên hết hiệu lực · `403` sai vai trò hoặc không có quyền phân hệ · `404` không tồn tại hoặc ngoài phạm vi · `409` sai trạng thái/trùng · `422` dữ liệu không hợp lệ.
- **Danh sách** nhận `page` (≥1), `pageSize` (1–100, mặc định 20), `q`, `status`, và tùy endpoint `from`, `to` (YYYY-MM-DD giờ VN), `shopcode`, `facilitycode`.
- **Chống gửi trùng:** header `Idempotency-Key` (tùy chọn) trên các endpoint ghi chú "idem".
- **Phân hệ** (cột "Trang") là khóa của `PAGE_ACCESS`; quản trị có thể tắt theo vai trò.

## Xác thực

| Method | Path | Mô tả |
| --- | --- | --- |
| POST | `/auth/login` | `{ username, password }` → `{ token, expiresAt, user }`. `user` có `role`, `shops`, `facilities`, `areas`, `permissions` (các trang được mở) |
| POST | `/auth/logout` | 204, thu hồi phiên. Gọi lặp vẫn 204 |
| GET | `/auth/me` | Người dùng hiện tại (cùng dạng `user` ở trên) |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }`; đổi mật khẩu và thu hồi mọi phiên đang mở |
| GET | `/health` | `{ status: 'ok', db: true }` |

## Danh mục (mọi vai trò)

| Method | Path | Ghi chú |
| --- | --- | --- |
| GET | `/shops` | Shop chỉ thấy shop của mình |
| GET | `/facilities`, `/routes`, `/vehicles`, `/service-areas` | |
| GET | `/statuses?objecttype=Parcel` | `{ catalog, transitions }` |

## Đọc dữ liệu nghiệp vụ

| Method | Path | Trang | Ghi chú |
| --- | --- | --- | --- |
| GET | `/shipments`, `/shipments/:code` | shipments (danh sách) | Chi tiết có `parcels`, `tracking`, `pickupTasks`, `codTransaction` (nếu được xem COD) |
| GET | `/parcels`, `/parcels/:code` | inventory (danh sách) | Chi tiết có `tracking`, `trips`, `receipts`, `incidents` |
| GET | `/pickup-tasks`, `/pickup-tasks/:code` | pickups | Có `parcelcodes` |
| GET | `/receipts`, `/receipts/:code` | warehouse | |
| GET | `/trips`, `/trips/:code` | trips | Có `parcels` theo thứ tự gán |
| GET | `/delivery-tasks`, `/delivery-tasks/:code` | deliveries | Có `attempts` |
| GET | `/returns`, `/returns/:code` | returns | Có `handovers` |
| GET | `/incidents`, `/incidents/:code` | incidents | |
| GET | `/cod`, `/cod/:code` | cod | Có `outstanding`; chi tiết có `allocations` |
| GET | `/cash-handovers`, `/cash-handovers/:code` | cash | Có `details` |
| GET | `/settlements`, `/settlements/:code` | settlements | Có `details` và các tổng |
| GET | `/dashboard?from&to&shop&facility&status` | overview | Kết quả `dashboardData()` của frontend |
| GET | `/reports/summary` | reports | Chỉ tiêu trang Báo cáo; số tài chính `null` nếu không được xem COD |
| GET | `/public/tracking/:code` | không cần đăng nhập | Mã vận đơn hoặc mã kiện; chỉ sự kiện công khai, không có thông tin cá nhân |
| GET | `/users` | ADMIN; DISPATCH với `?role=PICKUP\|SHIPPER` | |
| GET | `/roles` | ADMIN | `baseline` và `pages` đang bật theo vai trò |

## Thao tác ghi — ánh xạ từ `perform(action, payload)`

Thân yêu cầu dùng đúng tên trường payload của app. Mã trên đường dẫn thay cho trường mã trong payload.

| `perform()` action | Method & path | Vai trò | Thân yêu cầu |
| --- | --- | --- | --- |
| createShipment | POST `/shipments` | SHOP | sendername, senderphone, senderaddress, receivername, receiverphone, receiveraddress, pickupaddress, deliveryaddress, parceldescription, weight, length, width, height, codamount, declaredvalue, externalordercode?, shippingfeepayer?, senderprovincecode?, receiverprovincecode? |
| editShipment | PATCH `/shipments/:code` | SHOP | receivername, receiverphone, receiveraddress, deliveryaddress |
| cancelShipment | POST `/shipments/:code/cancel` | SHOP | — |
| createPickup | POST `/pickup-tasks` | DISPATCH | shipmentcode, assignedusercode, sourcefacilitycode, scheduledpickuptime? |
| pickupResult | POST `/pickup-tasks/:code/result` | PICKUP | pickupresult (`SUCCESS`/`FAILED`), note? |
| pickupHandover | POST `/pickup-tasks/:code/handover` | PICKUP | — |
| receiptConfirm | POST `/receipts` | WAREHOUSE | parcelcode, facilitycode, reconciliationresult?, discrepancydescription?, actualweight? |
| resolveReceipt | POST `/receipts/:code/resolve` | WAREHOUSE, MANAGER | resolution |
| sortParcel | POST `/parcels/:code/sort` | WAREHOUSE, DISPATCH | finalfacilitycode |
| receiveFailedDelivery | POST `/parcels/:code/receive-failed` | WAREHOUSE | — |
| createTrip | POST `/trips` | DISPATCH | routecode, vehiclecode, scheduleddeparture?, scheduledarrival? |
| addTripParcel | POST `/trips/:code/parcels` | DISPATCH | parcelcode |
| tripLoad | POST `/trips/:code/load` | WAREHOUSE | parcelcode |
| tripDepart | POST `/trips/:code/depart` | WAREHOUSE, DISPATCH | — |
| tripArrive | POST `/trips/:code/arrive` | WAREHOUSE, DISPATCH | — |
| tripReceive | POST `/trips/:code/receive` | WAREHOUSE | parcelcode |
| assignDelivery | POST `/delivery-tasks` | DISPATCH | parcelcode, shipperusercode |
| reassignDelivery | POST `/delivery-tasks/:code/reassign` | DISPATCH | shipperusercode |
| deliveryResult | POST `/delivery-tasks/:code/attempts` | SHIPPER | deliveryresult, amountcollected, deliveryproof?, failurereason?, note?, collectionmethod? → `{ attempt, codTransaction }` |
| createReturn | POST `/returns` | SHOP, DISPATCH, MANAGER | parcelcode, returnreason, returnfacilitycode?, returnaddress?, returnfee?, returnfeepayer? |
| decideReturn | POST `/returns/:code/decide` | MANAGER | decision (`APPROVED`/`REJECTED`) |
| departReturn | POST `/returns/:code/depart` | DISPATCH | — |
| receiveReturn | POST `/returns/:code/receive` | WAREHOUSE | — |
| handoverReturn | POST `/returns/:code/handover` | WAREHOUSE | handoverstatus (`CONFIRMED`/`REJECTED`), receivedbyname, receivedbyphone?, handoverproof? |
| createIncident | POST `/incidents` | PICKUP, WAREHOUSE, DISPATCH, SHIPPER, MANAGER | parcelcode, description, incidenttype?, assignedusercode?, blocksflow? |
| updateIncident | PATCH `/incidents/:code` | DISPATCH, WAREHOUSE, MANAGER | incidentstatus, resolution? |
| createCash | POST `/cash-handovers` (idem) | SHIPPER | codtransactioncode, amountsubmitted |
| confirmCash | POST `/cash-handovers/:code/confirm` (idem) | ACCOUNTANT | — |
| createSettlement | POST `/settlements` (idem) | ACCOUNTANT | shopcode, shipmentcodes (mảng hoặc chuỗi "a,b"), settlementperiod? |
| submitSettlement | POST `/settlements/:code/submit` | ACCOUNTANT | — |
| approveSettlement | POST `/settlements/:code/approve` (idem) | MANAGER | — |
| markSettlementPaid | POST `/settlements/:code/paid` | ACCOUNTANT | — |
| disputeSettlement | POST `/settlements/:code/dispute` | SHOP, ACCOUNTANT | reason |
| createUser | POST `/users` | ADMIN | username, fullname, role, password (12–72 byte), phonenumber? |
| resetPassword | PUT `/users/:usercode/password` | ADMIN | password (12–72 byte); thu hồi mọi phiên của tài khoản |
| toggleUser | POST `/users/:usercode/toggle` | ADMIN | — |
| changeRole | PUT `/users/:usercode/role` | ADMIN | role |
| setScope | PUT `/users/:usercode/scope` | ADMIN | field (`shops`/`facilities`/`areas`), values (mảng hoặc chuỗi "a,b") |
| setPermission | PUT `/roles/:role/permissions` | ADMIN | page, allowed |

Mỗi thao tác ghi chạy trong một giao dịch, ghi `tracking_events` khi đổi trạng thái kiện và một dòng `audit_logs`.
