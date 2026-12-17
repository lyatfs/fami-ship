# FAMI Ship Backend — Thiết kế

Ngày: 2026-12-16

## Mục đích

Dựng backend đầy đủ cho FAMI Ship để app chạy với dữ liệu thật trong PostgreSQL thay cho `localStorage`. Backend đi trước; frontend (`fami-ship/dist/` trên nhánh `main`) sẽ nối vào sau, nên lần này không sửa frontend.

Nguồn nghiệp vụ, theo thứ tự ưu tiên:
1. `fami-ship/dist/core.js` (`perform()`, `inScope()`, `canView()`, `shipmentStatus()`, `settlementTotals()`) và `fami-ship/dist/data.js` (`createSeed()`): hành vi app đang chạy.
2. `filemd.md` (mục 2 dữ liệu dùng chung, trạng thái, Phụ lục A từ điển dữ liệu).
3. `other/done/erd_va_dac_ta_bang.md`, `other/chuong_6_co_so_du_lieu_va_giao_dien.md`, `other/done/giao_dien_api_tai_chinh_quan_tri.md`, `other/done/ma_tran_phan_quyen.md`.

Khi tài liệu và `core.js` lệch nhau, theo `core.js` (để frontend nối vào không vỡ) và ghi lại chỗ lệch trong `docs/deviations.md`.

## Mục tiêu

- Project riêng `fami-ship-be/` (cạnh `fami-ship/`), repo git riêng.
- PostgreSQL chứa toàn bộ thực thể của app: danh mục (Shop, Facility, ServiceArea, Route, Vehicle), người dùng/vai trò/quyền/phạm vi, vận đơn, kiện, lịch sử, lấy hàng, phiếu nhận kho, chuyến, giao, lần giao, hoàn, bàn giao hoàn, sự cố, COD, nộp tiền, đối soát, StatusCatalog/StatusTransition, audit.
- Seed nạp **toàn bộ** dữ liệu mẫu: 5 shop (An Nhiên, Nhà sách Mộc, Gia dụng Bắc Nam, Thời trang Nét, Nông sản Việt), 4 kho, 5 tuyến, 3 xe, 11 tài khoản demo (mật khẩu `demo123`), 20 vận đơn và mọi bản ghi phụ thuộc đúng như `createSeed()` sinh ra.
- REST API phủ đủ 39 thao tác của `perform()` cộng các API đọc (danh sách có lọc/phân trang, chi tiết, tra cứu công khai, báo cáo).
- Kiểm tra quyền và phạm vi dữ liệu ở backend cho mọi yêu cầu.

## Không làm

- Không sửa frontend, không thêm lớp nối frontend.
- Không thanh toán thật, không tải tệp bằng chứng thật (chỉ lưu chuỗi mô tả/URL như demo), không gửi SMS/email.
- Không triển khai lên server/cloud.

## Thất bại dù chạy được

- API trả hình dạng dữ liệu khác tên trường của app (app dùng tên thường viết liền như `shipmentcode`, `parcelstatus`), khiến frontend phải đổi tên khắp nơi.
- Quy tắc chuyển trạng thái khác `perform()`.
- Ghi nghiệp vụ không nằm trong giao dịch, để dữ liệu dở dang khi lỗi.

## Cách tiếp cận

| Cách | Đánh đổi |
| --- | --- |
| **A. Node.js + Express + `pg`, SQL migration viết tay (đã chọn)** | Cùng ngôn ngữ với frontend, chuyển logic `perform()` sang dễ; ràng buộc CHECK/UNIQUE/FK ghép viết thẳng theo tài liệu. Đổi lại phải tự viết truy vấn. |
| B. NestJS + Prisma | Khung gọn, nhưng khó diễn đạt CHECK và FK ghép, thêm framework phải học. |
| C. Python FastAPI | Có `/docs` sẵn, nhưng phải viết lại toàn bộ logic bằng ngôn ngữ khác. |

Người dùng chọn A, đặt ở project riêng `fami-ship-be`.

## Thiết kế

### Công nghệ
- Node.js ≥ 20, ES modules, Express 5, `pg`, `bcryptjs`, `jsonwebtoken`, `zod` (kiểm tra đầu vào), `dotenv`.
- PostgreSQL 16 qua `docker-compose.yml`. Cấu hình bằng `.env` (`DATABASE_URL`, `JWT_SECRET`, `PORT=3000`); có `.env.example`.
- Migration: file `migrations/NNN_*.sql`, chạy bằng script nhỏ tự viết, lưu bảng `schema_migrations`.
- Kiểm thử: `node:test` + `supertest` chạy với một database test riêng.

### Cấu trúc
```
fami-ship-be/
  docker-compose.yml  .env.example  package.json  README.md
  migrations/          001_catalog.sql, 002_auth.sql, 003_shipment.sql, 004_warehouse.sql, 005_delivery.sql, 006_finance.sql, 007_status.sql
  seed/                seed.js (nạp dữ liệu từ bản sao data.js)
  src/
    app.js server.js db.js
    middleware/        auth.js, scope.js, error.js, idempotency.js
    modules/<nhánh>/   routes.js, service.js, (repo SQL trong service)
  test/
  docs/
```

### Cơ sở dữ liệu
- Tên bảng `snake_case` số nhiều (`shipments`, `parcels`, ...); tên cột giữ đúng tên trường của app (`shipmentcode`, `codamount`, ...). Khóa chính là mã nghiệp vụ dạng `varchar` (VD…, K…, COD…).
- Tiền `bigint` (đồng), khối lượng/kích thước `numeric`, thời điểm `timestamptz`.
- Ràng buộc lấy từ tài liệu: UNIQUE `codtransactions.shipmentcode` và `deliveryattemptcode`; CHECK `amountrequired > 0`, `0 <= amountcollected <= amountrequired`; CHECK nguồn phiếu nhận kho (chỉ áp khi dữ liệu demo cho phép — demo có phiếu nhận lại không nguồn, xem `docs/deviations.md`); các bảng phạm vi `user_shops`, `user_facilities`, `user_service_areas` khóa ghép, index chiều ngược; `status_catalog(objecttype, statuscode)` và `status_transitions` FK ghép.
- Trường mảng/JSON nhỏ trong demo (vd. danh sách kiện của chuyến) được tách thành bảng liên kết (`trip_parcels`, `pickup_task_parcels`, `cash_handover_details`, `settlement_details`).
- `audit_logs` ghi mọi thao tác ghi; `idempotency_keys` (usercode, operation, key, request hash, response).

### Xác thực và phân quyền
- `POST /api/auth/login` (trả JWT + thông tin user giống `DEMO_USERS`), `POST /api/auth/logout`, `GET /api/auth/me`.
- Vai trò: SHOP, PICKUP, WAREHOUSE, DISPATCH, SHIPPER, ACCOUNTANT, MANAGER, ADMIN. Quy tắc vai trò và phạm vi chuyển từ `requireRole`, `inScope`, `canView`, `rolePermissions` của `core.js`.
- Ngoài phạm vi trả 404, sai vai trò 403, sai trạng thái 409, dữ liệu sai 422 (theo tài liệu API).

### API
Tiền tố `/api`. Đọc: `GET` danh sách (lọc `q`, `status`, `from`, `to`, `shopcode`, `facilitycode`, `page`, `pageSize`) và chi tiết cho mọi thực thể; `GET /api/public/tracking/:code` không cần đăng nhập; `GET /api/reports/:report`; `GET /api/dashboard`.

Ghi: mỗi thao tác của `perform()` thành một endpoint, cùng tên dữ liệu đầu vào như payload hiện tại:

| Nhánh | Thao tác `perform()` → endpoint |
| --- | --- |
| Vận đơn | createShipment `POST /shipments`, editShipment `PATCH /shipments/:code`, cancelShipment `POST /shipments/:code/cancel` |
| Lấy hàng | createPickup `POST /pickup-tasks`, pickupResult `POST /pickup-tasks/:code/result`, pickupHandover `POST /pickup-tasks/:code/handover` |
| Kho | receiptConfirm `POST /receipts`, resolveReceipt `POST /receipts/:code/resolve`, sortParcel `POST /parcels/:code/sort`, receiveFailedDelivery `POST /parcels/:code/receive-failed` |
| Chuyến | createTrip `POST /trips`, addTripParcel `POST /trips/:code/parcels`, tripLoad `/load`, tripDepart `/depart`, tripArrive `/arrive`, tripReceive `/receive` |
| Giao | assignDelivery `POST /delivery-tasks`, reassignDelivery `POST /delivery-tasks/:code/reassign`, deliveryResult `POST /delivery-tasks/:code/attempts` |
| Hoàn | createReturn `POST /returns`, decideReturn `/decide`, departReturn `/depart`, receiveReturn `/receive`, handoverReturn `/handover` |
| Sự cố | createIncident `POST /incidents`, updateIncident `PATCH /incidents/:code` |
| COD và nộp tiền | createCash `POST /cash-handovers`, confirmCash `POST /cash-handovers/:code/confirm`; COD tự ghi khi giao đủ (như `codAfterDelivery`) |
| Đối soát | createSettlement `POST /settlements`, submitSettlement `/submit`, approveSettlement `/approve`, disputeSettlement `/dispute`, markSettlementPaid `/paid` |
| Quản trị | createUser `POST /users`, toggleUser `POST /users/:code/toggle`, changeRole `PUT /users/:code/role`, setScope `PUT /users/:code/scope`, setPermission `PUT /roles/:role/permissions` |

Mỗi thao tác ghi chạy trong một giao dịch, khóa dòng liên quan (`SELECT … FOR UPDATE`), ghi tracking/audit, nhận header `Idempotency-Key` cho các thao tác tài chính (createCash, createSettlement, approveSettlement, confirmCash). Trả `{ data, message }` như `message` của `perform()`.

### Seed
`npm run db:reset` = xoá schema, chạy migration, seed. Seed nạp `status_catalog`/`status_transitions` từ mục trạng thái trong `filemd.md`, rồi nạp từng mảng của `createSeed()` (bản sao `data.js` trong `seed/`), băm `demo123` cho mọi user.

### Kiểm thử
- Seed xong, số dòng mỗi bảng khớp `createSeed()`.
- Đăng nhập từng tài khoản demo; kiểm tra phạm vi (shop.an chỉ thấy vận đơn SHOP001).
- Luồng đầu-cuối: tạo vận đơn → lấy hàng → nhận kho → chuyến → giao đủ → COD → nộp tiền → xác nhận → lập/duyệt/chi trả đối soát.
- Các ca lỗi chính: sai vai trò, ngoài phạm vi, sai trạng thái, idempotency lặp.
- Đối chiếu kết quả với `fami-ship/tests.mjs` khi có ca tương ứng.

## Để builder quyết
Tên file nội bộ, cách chia service, thông báo lỗi chi tiết, cột phụ không có trong demo, cách sinh mã mới (giữ định dạng của hàm `code()` trong `core.js`).

## Quyết định do Claude đề xuất (người dùng chưa xác nhận riêng)
Express 5 + `pg` + JWT; cổng 3000; tên cột giữ nguyên tên trường của app; theo `core.js` khi lệch tài liệu; Docker Compose cho PostgreSQL.
