# FAMI Ship Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Backend REST + PostgreSQL đầy đủ cho FAMI Ship, nạp sẵn toàn bộ dữ liệu mẫu, phủ 39 thao tác của `perform()` và các API đọc, để frontend nối vào sau.

**Architecture:** Express 5 chia theo module nghiệp vụ (`src/modules/<nhánh>/{routes,service}.js`). Mỗi thao tác ghi là một hàm service chạy trong một giao dịch `pg` (`withTx`), khóa dòng bằng `SELECT … FOR UPDATE`, ghi tracking/audit, trả `{ data, message }`. Quy tắc nghiệp vụ được chuyển nguyên từ `fami-ship/dist/core.js` (nhánh `main`); phạm vi dữ liệu biểu diễn thành mệnh đề SQL. Dashboard/báo cáo nạp ảnh chụp dữ liệu trong phạm vi rồi chạy logic đã chuyển từ `dashboard.js` (đủ cho quy mô demo).

**Tech Stack:** Node.js ≥ 20 (máy có v26), ES modules, Express 5, `pg`, `bcryptjs`, `jsonwebtoken`, `zod`, `dotenv`; PostgreSQL 16 qua Docker Compose; kiểm thử `node:test` + `supertest`.

**Spec:** `docs/superpowers/specs/2026-12-16-fami-ship-be-design.md`

**Nguồn nghiệp vụ (đọc khi làm task tương ứng):**
- `/home/hechbros/Work/pptkht/fami-ship/dist/core.js` — `perform()` (dòng 111–322), `inScope`, `canView`, `PAGE_ACCESS`, `shipmentStatus`, `settlementTotals`, `code()`, `event()`, `codAfterDelivery()`.
- `/home/hechbros/Work/pptkht/fami-ship/dist/data.js` — `createSeed()`, `DEMO_USERS`, danh mục.
- `/home/hechbros/Work/pptkht/fami-ship/dist/dashboard.js` — `dashboardData()`, `reportDay()`.
- `/home/hechbros/Work/pptkht/fami-ship/dist/app.js:253` — `reportsPage()` (chỉ tiêu báo cáo).
- `/home/hechbros/Work/pptkht/fami-ship/tests.mjs` — luồng kiểm thử gốc.
- `/home/hechbros/Work/pptkht/filemd.md` dòng 73–291 (dữ liệu dùng chung, trạng thái), dòng 1348– (Phụ lục A).
- `/home/hechbros/Work/pptkht/other/done/danh_muc_trang_thai.md` (StatusCatalog/StatusTransition), `erd_va_dac_ta_bang.md`, `ma_tran_phan_quyen.md`, `giao_dien_api_tai_chinh_quan_tri.md`.

## Global Constraints

- Project tại `/home/hechbros/Work/pptkht/fami-ship-be/`, repo git riêng, nhánh `main`. Không sửa gì trong `fami-ship/`.
- Tên cột và tên trường JSON **giữ nguyên tên của app** (chữ thường viết liền: `shipmentcode`, `parcelstatus`, `codamount`, `scheduleddeparture`…). Tên bảng `snake_case` số nhiều.
- Khi tài liệu và `core.js` lệch nhau: theo `core.js`, ghi vào `docs/deviations.md`.
- Tiền `bigint` (đồng, trả về JSON dạng number), khối lượng/kích thước `numeric(10,2)` (trả về number), thời điểm `timestamptz` (trả về ISO string).
- Thông báo lỗi và `message` bằng tiếng Việt, lấy nguyên câu của `core.js` khi có.
- Mã lỗi HTTP: sai vai trò → 403; không tồn tại hoặc ngoài phạm vi → 404 (không lộ đối tượng); sai trạng thái/trùng → 409; dữ liệu sai → 422; chưa đăng nhập/phiên hết hiệu lực → 401. Thân lỗi: `{ "error": { "code": "<HTTP_NAME>", "message": "<tiếng Việt>", "traceId": "<uuid>" } }`.
- Thân thành công: `{ "data": …, "message"?: "…" }`; danh sách: `{ "data": [...], "page", "pageSize", "total" }`.
- Mật khẩu demo `demo123`, băm bằng bcrypt (cost 10). Không bao giờ trả `passwordhash`.
- Cổng API `3000`. PostgreSQL trong Docker ánh xạ cổng host `5433` (tránh đụng Postgres cài sẵn). DB chính `fami_ship`, DB test `fami_ship_test`.
- Theo `AGENT.md`: người dùng tự chạy dev server. Chỉ khởi động container Postgres / server khi người dùng đồng ý; test dùng `supertest` (không mở cổng).

## Review Focus

1. **Shipper nhập tiền thu lớn hơn COD** (`amountcollected > codamount` còn lại) — người dùng mong lỗi 422 "Tiền thực thu vượt số COD phải thu.", không phải 500 do CHECK `amountcollected <= amountrequired`. Test ở Task 9.
2. **Hai yêu cầu đồng thời trên cùng kiện** (vd. hai lần `assignDelivery` cùng `parcelcode`) — đúng một thành công, lần kia 409; không có hai nhiệm vụ giao hoạt động. Test ở Task 9 (chạy `Promise.all`).
3. **Tài khoản bị khóa nhưng token cũ còn hạn** — yêu cầu kế tiếp phải 401. Test ở Task 6.
4. **JSON hỏng, mã rác, tham số phân trang vô lý** (`page=0`, `pageSize=100000`, body không phải JSON) — 422/404 có thông báo tiếng Việt, `pageSize` kẹp tối đa 100, không bao giờ lộ stack trace. Test ở Task 4 và Task 7.
5. **Vi phạm ràng buộc CSDL lọt qua service** (unique `23505`, check `23514`, FK `23503`) — ánh xạ thành 409/422/422, không 500. Test ở Task 4.

---

## Cấu trúc file

```
fami-ship-be/
  package.json  docker-compose.yml  .env.example  .gitignore  README.md
  migrations/
    001_catalog.sql      shops, facilities, service_areas, routes, vehicles
    002_auth.sql         users, roles, user_roles, permissions, role_permissions,
                         user_shops, user_facilities, user_service_areas, sessions
    003_shipment.sql     shipments, parcels, tracking_events, pickup_tasks, pickup_task_parcels
    004_warehouse.sql    trips, trip_parcels, warehouse_receipts
    005_delivery.sql     delivery_tasks, delivery_attempts, return_requests, return_handovers, incidents
    006_finance.sql      cod_transactions, cash_handovers, cash_handover_details,
                         settlements, settlement_details, settlement_locks
    007_system.sql       status_catalog, status_transitions, audit_logs, idempotency_keys
  scripts/
    migrate.js           chạy migrations chưa áp dụng (bảng schema_migrations)
    reset.js             DROP SCHEMA public CASCADE → migrate → seed
  seed/
    demo-data.js         bản sao NGUYÊN VĂN fami-ship/dist/data.js (nhánh main)
    statuses.js          danh mục trạng thái + chuyển đổi (từ danh_muc_trang_thai.md)
    seed.js              seed(client): nạp mọi thứ
  src/
    server.js            listen(PORT)
    app.js               createApp(): express app, mount routers, error handler
    config.js            đọc .env
    db.js                pool, query(), withTx(fn)
    lib/
      errors.js          AppError + forbidden/notFound/conflict/invalid/unauthorized
      codes.js           nextCode(client, table, column, prefix)
      access.js          ROLES, PAGE_ACCESS, canView(client,user,page), requireRole
      scope.js           parcelScope(user, alias) → { sql, params }, assertParcelInScope
      events.js          setParcelStatus(...), recomputeShipmentStatus(...)
      audit.js           audit(client, user, action, entity)
      users.js           loadUserProfile(client, usercode) → user shape của app
      list.js            parseListQuery(req.query), paged(...)
      snapshot.js        loadSnapshot(client) → state shape giống createSeed()
    middleware/
      auth.js            authenticate, requirePage(page)
      idempotency.js     idempotent(operation)
      error.js           notFoundRoute, errorHandler
    modules/
      auth/              routes.js service.js
      catalog/           routes.js
      admin/             routes.js service.js
      shipments/         routes.js service.js
      pickups/           routes.js service.js
      warehouse/         routes.js service.js
      trips/             routes.js service.js
      deliveries/        routes.js service.js
      returns/           routes.js service.js
      incidents/         routes.js service.js
      finance/           routes.js cod.js cash.js settlements.js
      reports/           routes.js dashboard.js reports.js tracking.js
  test/
    helpers.js           resetDb(), api(), login(username) → token, as(username)
    *.test.js
  docs/  api.md  deviations.md
```

---

### Task 1: Khung project, Docker Postgres, kết nối DB, health check

**Files:**
- Create: `package.json`, `docker-compose.yml`, `.env.example`, `.gitignore`, `src/config.js`, `src/db.js`, `src/app.js`, `src/server.js`, `src/middleware/error.js`, `src/lib/errors.js`, `scripts/migrate.js`, `test/helpers.js`
- Test: `test/health.test.js`

**Interfaces:**
- Produces:
  - `config = { port, databaseUrl, testDatabaseUrl, jwtSecret, jwtTtl }` (mặc định `PORT=3000`, `JWT_TTL=8h`).
  - `db.pool`, `db.query(text, params) → Promise<pg.QueryResult>`, `db.withTx(async client => T) → Promise<T>` (BEGIN/COMMIT, ROLLBACK khi ném lỗi, luôn release).
  - `class AppError extends Error { status; code; }` và `forbidden(msg?)`, `notFound(msg?)`, `conflict(msg)`, `invalid(msg)`, `unauthorized(msg?)` trả về `AppError`. Thông báo mặc định: 403 `'Bạn không có quyền thực hiện thao tác này.'`, 404 `'Bản ghi không tồn tại hoặc ngoài phạm vi.'`, 401 `'Phiên đăng nhập không hợp lệ.'`.
  - `createApp() → express.Application` gồm `express.json()`, `GET /api/health → 200 { data: { status: 'ok', db: true } }` (chạy `SELECT 1`), `notFoundRoute` (404) và `errorHandler`.
  - `scripts/migrate.js` export `migrate(client)` và chạy được bằng CLI.
  - `test/helpers.js`: đặt `process.env.DATABASE_URL = TEST_DATABASE_URL` trước khi import app; `api()` trả `supertest(createApp())`.

- [ ] **Step 1:** Tạo `package.json` (`"type": "module"`, `engines.node >=20`), scripts: `dev` = `node --watch src/server.js`, `start` = `node src/server.js`, `db:migrate` = `node scripts/migrate.js`, `db:reset` = `node scripts/reset.js`, `test` = `node --test --test-concurrency=1 test/`. Cài: `express@5 pg bcryptjs jsonwebtoken zod dotenv`; dev: `supertest`.
- [ ] **Step 2:** `docker-compose.yml`: service `db`, image `postgres:16`, `POSTGRES_USER=fami`, `POSTGRES_PASSWORD=fami`, `POSTGRES_DB=fami_ship`, cổng `5433:5432`, volume `pgdata`, file init `docker/init.sql` tạo thêm DB `fami_ship_test`. `.env.example`: `DATABASE_URL=postgres://fami:fami@localhost:5433/fami_ship`, `TEST_DATABASE_URL=postgres://fami:fami@localhost:5433/fami_ship_test`, `JWT_SECRET=change-me`, `PORT=3000`. `.gitignore`: `node_modules`, `.env`.
- [ ] **Step 3: Viết test thất bại** `test/health.test.js`: `GET /api/health` → 200, `body.data.status === 'ok'`, `body.data.db === true`; `GET /api/khong-co` → 404, `body.error.code === 'NOT_FOUND'`, có `traceId`.
- [ ] **Step 4:** Hỏi người dùng cho phép chạy `docker compose up -d db` (container nền). Sau khi đồng ý: chạy, rồi `cp .env.example .env`.
- [ ] **Step 5:** Chạy `npm test` → FAIL (chưa có app).
- [ ] **Step 6:** Viết `config.js`, `db.js`, `errors.js`, `error.js`, `app.js`, `server.js`, `migrate.js` (đọc `migrations/*.sql` theo tên, bỏ qua file đã có trong `schema_migrations(filename text primary key, appliedat timestamptz)`; mỗi file một giao dịch). `errorHandler`: `AppError` → status của nó; `SyntaxError` từ body-parser (`err.type === 'entity.parse.failed'`) → 422 `'Dữ liệu gửi lên không phải JSON hợp lệ.'`; `ZodError` → 422 với thông báo của issue đầu; lỗi pg `23505` → 409 `'Dữ liệu bị trùng.'`, `23514`/`23503`/`22P02` → 422 `'Dữ liệu không hợp lệ.'`; còn lại → 500 `'Lỗi hệ thống.'` và `console.error` kèm `traceId`. Không bao giờ gửi `err.stack`.
- [ ] **Step 7:** `npm test` → PASS.
- [ ] **Step 8: Commit** `chore: scaffold express app with postgres health check`.

---

### Task 2: Schema (migrations 001–007)

**Files:**
- Create: `migrations/001_catalog.sql` … `migrations/007_system.sql`, `scripts/reset.js` (tạm thời chỉ drop + migrate; seed thêm ở Task 3)
- Test: `test/schema.test.js`

**Interfaces:**
- Consumes: `migrate(client)` (Task 1).
- Produces: `resetDb()` trong `test/helpers.js` (gọi `reset({ seed })`); export `reset({ seed = true })` từ `scripts/reset.js`.

Bảng và cột (mọi mã nghiệp vụ là `varchar(32)` PK; "NULL" = cho phép NULL; mặc định NOT NULL). Cột thêm so với Phụ lục A là các cột `core.js` đang ghi:

| Bảng | Cột |
| --- | --- |
| shops | shopcode PK, shopname, contactname NULL, contactphone NULL, defaultpickupaddress NULL, cooperationstatus default 'ACTIVE' |
| facilities | facilitycode PK, facilityname, facilitytype default 'WAREHOUSE', provincecode, districtcode NULL, address NULL, operatingstatus default 'ACTIVE' |
| service_areas | serviceareacode PK, provincecode, provincename, districtcode NULL, districtname NULL, facilitycode FK NULL, serviceareatype default 'BOTH', serviceareastatus default 'ACTIVE' |
| routes | routecode PK, sourcefacilitycode FK, destinationfacilitycode FK, distance NULL, estimatedtraveltime NULL, routestatus default 'ACTIVE'; CHECK nguồn ≠ đích |
| vehicles | vehiclecode PK, vehicletype, payloadcapacity numeric, volumecapacity numeric, vehiclestatus |
| users | usercode PK, username UNIQUE, fullname, passwordhash, phonenumber NULL, accountstatus CHECK IN ('ACTIVE','INACTIVE') |
| roles / permissions | rolecode PK, rolename / permissioncode PK, permissionname |
| user_roles | (usercode, rolecode) PK, index rolecode |
| role_permissions | (rolecode, permissioncode) PK, index permissioncode |
| user_shops | (usercode, shopcode) PK, linkstatus default 'ACTIVE', linkedat default now(); index (shopcode, linkstatus) |
| user_facilities | (usercode, facilitycode) PK, assignmenttype default 'STAFF', assignmentstatus default 'ACTIVE', validfrom default now(), validto NULL; CHECK validto ≥ validfrom |
| user_service_areas | (usercode, serviceareacode) PK, assignmentstatus, validfrom, validto NULL; CHECK như trên |
| sessions | sessionid uuid PK, usercode FK, createdat, expiresat, revokedat NULL |
| shipments | mọi trường của shipment trong `createSeed()`/`createShipment` + shipmentstatus; tiền bigint; CHECK codamount ≥ 0, declaredvalue ≥ 0, shippingfeepayer IN ('SHOP','RECEIVER'); UNIQUE (shopcode, externalordercode) WHERE externalordercode <> '' |
| parcels | parcelcode PK, shipmentcode FK, parceldescription, weight, length, width, height (numeric > 0), parcelcondition, parcelstatus, currentfacilitycode FK NULL, finalfacilitycode FK NULL, actualweight NULL, actuallength/actualwidth/actualheight NULL, measuredbyusercode NULL, measuredat NULL |
| tracking_events | trackingeventcode PK, shipmentcode FK, parcelcode FK NULL, eventscope default 'PARCEL', eventtype, previousstatus NULL, newstatus, occurredat, performedbyusercode FK NULL, facilitycode NULL, tripcode NULL, ispublic boolean, note; index (shipmentcode, occurredat) |
| pickup_tasks | pickuptaskcode PK, shipmentcode FK, assignedusercode FK, sourcefacilitycode FK, scheduledpickuptime, actualpickuptime NULL, pickupresult NULL, taskstatus, handoverstatus, handoverat NULL, note NULL |
| pickup_task_parcels | (pickuptaskcode, parcelcode) PK, pickupresult NULL |
| trips | tripcode PK, routecode FK, vehiclecode FK, scheduleddeparture, scheduledarrival NULL, actualdeparture NULL, actualarrival NULL, tripstatus |
| trip_parcels | (tripcode, parcelcode) PK, parceltripstatus, loadingtime NULL, unloadingtime NULL, position int (giữ thứ tự gán) |
| warehouse_receipts | warehousereceiptcode PK, parcelcode FK, facilitycode FK, pickuptaskcode FK NULL, tripcode FK NULL, confirmedbyusercode FK, receivedat, parcelcondition, reconciliationresult, discrepancydescription default '', actualweight NULL, resolvedbyusercode NULL, resolvedat NULL; CHECK NOT (pickuptaskcode IS NOT NULL AND tripcode IS NOT NULL) |
| delivery_tasks | deliverytaskcode PK, parcelcode FK, shipperusercode FK, assignedbyusercode FK, assigneddate, deliveryorder int, taskstatus, returnedtofacilityat NULL, returnedtofacilitybyusercode NULL; UNIQUE (parcelcode) WHERE taskstatus IN ('ASSIGNED','IN_PROGRESS') |
| delivery_attempts | deliveryattemptcode PK, deliverytaskcode FK, deliverytime, deliveryresult, failurereason default '', deliveryproof default '', note default '', amountcollected bigint ≥ 0, collectionmethod, collectedat NULL, updatedbyusercode NULL |
| return_requests | returnrequestcode PK, shipmentcode FK, parcelcode FK, deliveryattemptcode FK NULL, returnreason, returnfacilitycode FK, returnrecipienttype, returnaddress default '', returnfee bigint NULL, returnfeepayer, createdat, createdbyusercode NULL, approvedbyusercode NULL, approvedat NULL, returnstatus; UNIQUE (parcelcode) WHERE returnstatus NOT IN ('REJECTED','CANCELLED','COMPLETED') |
| return_handovers | returnhandovercode PK, returnrequestcode FK, facilitycode FK, recipienttype, recipientname NULL, recipientphone NULL, receivedbyname, receivedbyphone default '', handedoverbyusercode FK, handedoverat, handoverproof default '', handoverstatus |
| incidents | incidentcode PK, parcelcode FK, incidenttype, description, reportedbyusercode FK, reportedat, assignedusercode NULL, incidentstatus, resolution default '', resolvedbyusercode NULL, resolvedat NULL, blocksflow boolean |
| cod_transactions | codtransactioncode PK, shipmentcode FK UNIQUE, deliverytaskcode FK, deliveryattemptcode FK UNIQUE, amountrequired bigint CHECK > 0, amountcollected bigint CHECK 0..amountrequired, collectionmethod, collectedat NULL, shipperusercode FK, collectionstatus; index (shipperusercode, collectionstatus) |
| cash_handovers | cashhandovercode PK, shipperusercode FK, amountrequired bigint > 0, amountsubmitted bigint > 0, discrepancyamount bigint, submittedat, confirmedbyusercode NULL, confirmedat NULL, handoverstatus; CHECK discrepancyamount = amountsubmitted − amountrequired; CHECK handoverstatus NOT IN ('CONFIRMED','DISCREPANCY') OR confirmedbyusercode IS NOT NULL |
| cash_handover_details | (cashhandovercode, codtransactioncode) PK, allocatedamount bigint > 0 |
| settlements | settlementcode PK, shopcode FK, settlementperiod, settlementstatus, totalcod, shippingfeedeductions, returnfeedeductions, otherdeductions, feesdeductions, amountpayable, shopreceivable, amountpaid (bigint ≥ 0); approvedbyusercode NULL, approvedat NULL, disputereason NULL, createdat; CHECK feesdeductions = tổng 3 khoản, amountpayable = greatest(totalcod − feesdeductions,0), shopreceivable = greatest(feesdeductions − totalcod,0), amountpaid ≤ amountpayable |
| settlement_details | (settlementcode, shipmentcode) PK, codtransactioncode FK NULL, codincludedamount, shippingfeededuction, returnfeededuction, otherdeduction (≥ 0), includedamount (có thể âm; CHECK = cod − 3 khoản) |
| settlement_locks | shipmentcode PK FK, settlementcode FK — giữ chỗ khi đợt APPROVED/PAID |
| status_catalog | (objecttype, statuscode) PK, statusname, isterminal, description NULL |
| status_transitions | (objecttype, fromstatuscode, tostatuscode) PK, FK ghép về status_catalog cả hai đầu, allowedrolecode FK NULL, conditiondescription |
| audit_logs | id bigserial PK, action, usercode NULL, at default now(), entity default '', detail jsonb NULL |
| idempotency_keys | (usercode, operation, key) PK, requesthash, status int, response jsonb, createdat |

- [ ] **Step 1: Viết test thất bại** `test/schema.test.js` (sau `resetDb({ seed: false })`): mọi bảng trong danh sách trên tồn tại (`information_schema.tables`); chèn `cod_transactions` với `amountrequired = 0` → lỗi mã `23514`; chèn `warehouse_receipts` có cả `pickuptaskcode` lẫn `tripcode` → `23514`; chèn hai `cod_transactions` cùng `shipmentcode` → `23505`.
- [ ] **Step 2:** `npm test -- test/schema.test.js` → FAIL.
- [ ] **Step 3:** Viết 7 file migration theo bảng trên và `scripts/reset.js`.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Commit** `feat: add postgres schema migrations`.

---

### Task 3: Seed toàn bộ dữ liệu mẫu

**Files:**
- Create: `seed/demo-data.js` (copy nguyên văn `fami-ship/dist/data.js` từ nhánh `main` bằng `git -C ../fami-ship show main:dist/data.js > seed/demo-data.js`), `seed/statuses.js`, `seed/seed.js`
- Modify: `scripts/reset.js` (gọi seed)
- Test: `test/seed.test.js`

**Interfaces:**
- Consumes: `reset()`; `createSeed`, `DEMO_USERS`, `SHOPS`, `FACILITIES`, `ROUTES`, `VEHICLES`, `ROLE_NAMES` từ `seed/demo-data.js`; `PAGE_ACCESS`, `ROLES` từ `src/lib/access.js` (tạo file này ở task này với hai hằng số chép từ `core.js`; Task 4 bổ sung hàm).
- Produces: `seed(client)`; `STATUS_CATALOG: Array<{objecttype,statuscode,statusname,isterminal}>`, `STATUS_TRANSITIONS: Array<{objecttype,fromstatuscode,tostatuscode,allowedrolecode,conditiondescription}>`.

Quy tắc nạp:
- `roles` từ `ROLE_NAMES`; `permissions`: mỗi khóa của `PAGE_ACCESS` thành `permissioncode = 'page:<khóa>'`, tên = tiêu đề trang (`PAGE_TITLES` trong `app.js:69`, thêm `tracking: 'Tra cứu hành trình'`); `role_permissions`: mọi cặp (role, page) có trong `PAGE_ACCESS`.
- `service_areas`: 4 dòng `HN`, `DN`, `HCM`, `CT` (serviceareacode = provincecode; tên tỉnh: Hà Nội, Đà Nẵng, TP. Hồ Chí Minh, Cần Thơ; facilitycode HN01/DN01/HCM01/CT01). User `areas` → `user_service_areas`.
- Users: `passwordhash = bcrypt('demo123')` (băm một lần, dùng chung), `user_roles` một dòng theo `role`, `shops/facilities/areas` → ba bảng phạm vi.
- `shipmentstatus` của từng shipment tính bằng hàm `deriveShipmentStatus(parcelStatuses: string[]) → string` (tạo ở `src/lib/events.js`, logic chép từ `shipmentStatus` của `core.js`).
- `pickupTasks[].parcelcodes` → `pickup_task_parcels`; `trips[].parcels` → `trip_parcels` (`position` theo thứ tự mảng); `cashHandovers[].details` → `cash_handover_details`; `settlements[].details` → `settlement_details` + tính tổng như `settlementTotals` và `includedamount = cod − khấu trừ`; đợt `APPROVED`/`PAID` → `settlement_locks`.
- `status_catalog`/`status_transitions` theo bảng trong `danh_muc_trang_thai.md` và mục "Chuyển trạng thái sau giao thất bại" của `filemd.md` (`allowedrolecode` NULL cho chuyển đổi do hệ thống).
- Chèn theo thứ tự FK; toàn bộ seed trong một giao dịch.

- [ ] **Step 1: Viết test thất bại** `test/seed.test.js`: với `s = createSeed()`, số dòng mỗi bảng bằng độ dài mảng tương ứng (`shops 5`, `facilities 4`, `routes 5`, `vehicles 3`, `users 11`, `shipments = s.shipments.length` (21), `parcels = s.parcels.length` (22), `tracking_events = s.tracking.length`, `pickup_tasks`, `warehouse_receipts`, `trips 3`, `delivery_tasks`, `delivery_attempts`, `return_requests 5`, `return_handovers 1`, `incidents 2`, `cod_transactions 2`, `cash_handovers 2`, `settlements 2`); shop `SHOP001` có `shopname = 'Cửa hàng An Nhiên'`; `shipmentstatus` của `VD20261208020` là `PARTIALLY_DELIVERED`, của `VD20261208021` là `DELIVERED`; `settlements.DS001.amountpayable` bằng `codincludedamount − 25000`; `bcrypt.compare('demo123', passwordhash của shop.an)` là true; `status_transitions` có dòng Parcel `DELIVERY_FAILED → AT_DESTINATION` và không có `DELIVERY_FAILED → OUT_FOR_DELIVERY`.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3:** Copy `demo-data.js`, viết `statuses.js`, `seed.js`, `deriveShipmentStatus`, nối vào `reset.js`.
- [ ] **Step 4:** Test → PASS. Chạy `npm run db:reset` trên DB chính → in tổng số dòng đã nạp.
- [ ] **Step 5: Commit** `feat: seed full FAMI Ship demo data`.

---

### Task 4: Thư viện lõi (mã, phạm vi, trạng thái, audit, phân trang)

**Files:**
- Create: `src/lib/codes.js`, `src/lib/scope.js`, `src/lib/events.js` (bổ sung), `src/lib/audit.js`, `src/lib/users.js`, `src/lib/list.js`; Modify: `src/lib/access.js`
- Test: `test/lib.test.js`, `test/errors.test.js`

**Interfaces:**
- Produces:
  - `nextCode(client, table, column, prefix) → Promise<string>`: lấy `pg_advisory_xact_lock(hashtext(table))`, rồi `prefix + pad3(max(3 chữ số cuối của phần số trong mọi mã) + 1)` — đúng quy tắc của `code()` trong `core.js`.
  - `loadUserProfile(client, usercode) → { usercode, username, fullname, role, shops[], facilities[], areas[], accountstatus, phonenumber }` (đúng dạng `DEMO_USERS`; chỉ lấy liên kết `ACTIVE`).
  - `ROLES`, `PAGE_ACCESS`; `requireRole(user, roles[])` ném `forbidden()`; `canView(client, user, page) → Promise<boolean>` = user ACTIVE ∧ `PAGE_ACCESS[page]` chứa role ∧ có dòng `role_permissions(role,'page:'+page)`.
  - `parcelScope(user, alias = 'p') → { sql: string, params: any[] }` — mệnh đề SQL tương đương `inScope` (SHOP: shipment của kiện thuộc `user.shops`; PICKUP: tồn tại pickup task của user chứa kiện; SHIPPER: tồn tại delivery task của user cho kiện; WAREHOUSE: `currentfacilitycode = ANY(facilities)`; DISPATCH: current hoặc final thuộc facilities; ACCOUNTANT/MANAGER/ADMIN: `TRUE`). Tham số đánh số bắt đầu từ `$1`; hàm nhận thêm `offset` để ghép vào truy vấn có sẵn tham số: `parcelScope(user, alias, offset)`.
  - `lockParcel(client, parcelcode) → parcel` (`FOR UPDATE`, ném `notFound('Kiện không tồn tại hoặc ngoài phạm vi.')`); `assertParcelInScope(client, user, parcelcode)` ném `notFound('Dữ liệu nằm ngoài phạm vi được phân công.')`.
  - `setParcelStatus(client, { parcel, status, user, note, ispublic = true, tripcode = null }) → Promise<void>`: cập nhật `parcels.parcelstatus`, chèn `tracking_events` (mã `nextCode('tracking_events','trackingeventcode','TE')`, `facilitycode = parcel.currentfacilitycode` sau cập nhật), rồi `recomputeShipmentStatus`.
  - `recomputeShipmentStatus(client, shipmentcode, user) → Promise<string>`: tính bằng `deriveShipmentStatus`; nếu khác giá trị cũ thì cập nhật và chèn tracking `eventscope = 'SHIPMENT'`, `parcelcode NULL`.
  - `assertNoBlockingIncident(client, parcelcode)` ném `conflict('Kiện đang có sự cố chặn luồng. Hãy xử lý sự cố trước.')`.
  - `audit(client, user, action, entity, detail?)`.
  - `parseListQuery(query) → { page ≥1, pageSize 1..100 (mặc định 20), q, status, from, to, shopcode, facilitycode }`; `paged(client, baseSql, params, { orderBy, page, pageSize }) → { data, page, pageSize, total }`.
  - `positive(value, name, allowZero=false) → number` ném `invalid('<name> phải là số lớn hơn 0.' | 'không âm.')`.

- [ ] **Step 1: Viết test thất bại** `test/lib.test.js` (sau `resetDb()`): `nextCode(c,'shipments','shipmentcode','VD20261216')` → `'VD20261216022'`; `nextCode(c,'parcels','parcelcode','K20261216')` → `'K20261216023'`; `nextCode(c,'tracking_events','trackingeventcode','TE')` trả mã chưa tồn tại; `loadUserProfile('U006').facilities` = `['HN01','DN01','HCM01','CT01']` (không cần thứ tự → so sánh sau sort); `parcelScope` của `U001` trả đúng các kiện thuộc SHOP001 (đếm bằng `createSeed()`); của `U004` (kho HN) chỉ kiện có `currentfacilitycode='HN01'`; `canView(U011,'cod')` false, `canView(U009,'cod')` true; `setParcelStatus` cho `K20261208008` sang `DELIVERED` làm `shipments.VD20261208008.shipmentstatus = 'DELIVERED'` và thêm 2 tracking (PARCEL + SHIPMENT).
- [ ] **Step 2: Viết test thất bại** `test/errors.test.js`: route test tạm (mount trong test bằng `createApp({ extraRoutes })` — thêm tham số tùy chọn `extraRoutes(router)` cho `createApp`) ném lỗi pg giả `{ code: '23505' }` → 409; `{ code: '23514' }` → 422; ném `new Error('boom')` → 500 và thân không chứa `boom`; POST body `'{khong-json'` với `Content-Type: application/json` → 422 `'Dữ liệu gửi lên không phải JSON hợp lệ.'`.
- [ ] **Step 3:** Test → FAIL.
- [ ] **Step 4:** Viết các module lib.
- [ ] **Step 5:** Test → PASS.
- [ ] **Step 6: Commit** `feat: add core libs for codes, scope, status events and errors`.

---

### Task 5: Xác thực (login, logout, me) và middleware

**Files:**
- Create: `src/modules/auth/routes.js`, `src/modules/auth/service.js`, `src/middleware/auth.js`
- Modify: `src/app.js`, `test/helpers.js` (thêm `login(username) → token`, `as(username) → { get, post, put, patch }` gắn `Authorization: Bearer`)
- Test: `test/auth.test.js`

**Interfaces:**
- Consumes: `loadUserProfile`, `canView`.
- Produces:
  - `POST /api/auth/login { username, password }` → 200 `{ data: { token, expiresAt, user } }` (`user` = `loadUserProfile` + `permissions: string[]` = các page user `canView`). Sai thông tin hoặc tài khoản INACTIVE → 401 `'Tên đăng nhập hoặc mật khẩu không đúng.'` (một thông báo chung).
  - Token JWT HS256, payload `{ sub: usercode, sid: sessionid }`, hết hạn `config.jwtTtl`; chèn `sessions`.
  - `POST /api/auth/logout` → 204, đặt `revokedat`; gọi lại vẫn 204.
  - `GET /api/auth/me` → 200 `{ data: user }`.
  - `authenticate` (middleware): kiểm JWT, session chưa thu hồi/chưa hết hạn, user ACTIVE (đọc DB mỗi yêu cầu) → `req.user`; ngược lại 401.
  - `requirePage(page)` → 403 nếu `!canView`.

- [ ] **Step 1: Viết test thất bại** `test/auth.test.js`: đăng nhập được cả 11 tài khoản demo với `demo123`, `user.role` khớp `DEMO_USERS`; `shop.an` có `permissions` chứa `'shipments'`, không chứa `'cod'`; sai mật khẩu → 401; không token → `GET /api/auth/me` 401; token rác → 401; logout rồi dùng lại token → 401; không bao giờ có trường `passwordhash` trong phản hồi.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3:** Viết service/routes/middleware, mount `/api/auth`.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Commit** `feat: add JWT auth with revocable sessions`.

---

### Task 6: Danh mục và quản trị (users, phạm vi, quyền)

**Files:**
- Create: `src/modules/catalog/routes.js`, `src/modules/admin/routes.js`, `src/modules/admin/service.js`
- Test: `test/admin.test.js`

**Interfaces:**
- Consumes: `authenticate`, `requirePage`, `requireRole`, `nextCode`, `audit`, `withTx`.
- Produces (mọi route dưới `authenticate`):
  - Danh mục (mọi vai trò đã đăng nhập): `GET /api/shops`, `/api/facilities`, `/api/routes`, `/api/vehicles`, `/api/service-areas`, `GET /api/statuses?objecttype=` (catalog + transitions). SHOP chỉ thấy shop của mình ở `/api/shops`.
  - `GET /api/users` (ADMIN; trả dạng `loadUserProfile`, thêm cho DISPATCH danh sách tối giản khi `?role=PICKUP|SHIPPER` để chọn người phân công — chỉ `usercode, fullname, role, facilities, areas, accountstatus`).
  - `POST /api/users { username, fullname, role }` → 201 (createUser; mật khẩu `demo123`; `message: 'Đã tạo tài khoản demo. Mật khẩu demo chung: demo123.'`).
  - `POST /api/users/:usercode/toggle` (toggleUser; tự khóa → 409 `'Không thể tự khóa tài khoản đang sử dụng.'`; khi khóa: thu hồi mọi session của user).
  - `PUT /api/users/:usercode/role { role }` (changeRole; thu hồi session của user).
  - `PUT /api/users/:usercode/scope { field: 'shops'|'facilities'|'areas', values: string[] | "a,b" }` (setScope; thay toàn bộ liên kết của loại đó; mã lạ → 422 `'Có mã phạm vi không hợp lệ.'`).
  - `GET /api/roles` (ADMIN: role + danh sách page được phép + baseline `PAGE_ACCESS`), `PUT /api/roles/:role/permissions { page, allowed: boolean }` (setPermission; page ngoài baseline → 422 như `core.js`).
  - Audit ghi giá trị trước/sau cho mọi thao tác quản trị, không chứa mật khẩu.

- [ ] **Step 1: Viết test thất bại** `test/admin.test.js`: `quantri` tạo user `test.shop` vai trò SHOP → đăng nhập được bằng `demo123`; trùng username → 409; `shop.an` gọi `POST /api/users` → 403; `quantri` khóa `U007` → token cũ của `shipper.hcm` bị 401 ngay yêu cầu kế tiếp (Review Focus 3); `quantri` tự khóa → 409; setScope `U004` facilities `['HCM01']` → `GET /api/auth/me` của `kho.hn` trả `facilities: ['HCM01']`; setScope mã `'XX'` → 422; setPermission tắt `cod` của SHIPPER → `shipper.hcm` gọi `GET /api/cod` (Task 10) — **ở task này** kiểm bằng `GET /api/auth/me` không còn `'cod'` trong `permissions`; `audit_logs` có dòng `toggleUser`.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3:** Viết routes/service.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Commit** `feat: add catalog and admin endpoints`.

---

### Task 7: Vận đơn và lấy hàng

**Files:**
- Create: `src/modules/shipments/{routes,service}.js`, `src/modules/pickups/{routes,service}.js`
- Test: `test/shipments.test.js`, `test/pickups.test.js`

**Interfaces:**
- Consumes: lib Task 4, `authenticate`, `requirePage`.
- Produces:
  - `GET /api/shipments` (page `shipments`; lọc `q` trên shipmentcode/externalordercode/receivername/receiverphone, `status` = shipmentstatus, `from/to` theo `createddate` giờ VN, `shopcode`; chỉ vận đơn có ≥1 kiện trong phạm vi) — mỗi dòng kèm `parcels: [{parcelcode, parcelstatus}]`.
  - `GET /api/shipments/:code` → shipment + `parcels[]` + `tracking[]` + `pickupTasks[]` + `codTransaction` (nếu user `canView('cod')`); ngoài phạm vi → 404.
  - `POST /api/shipments` (createShipment): kiểm như `core.js` (9 trường bắt buộc, SĐT `^0\d{9}$`, số dương, COD/giá trị khai báo ≥ 0, trùng `externalordercode` trong shop → 409); mã `VD<yyyymmdd giờ VN>`/`K<yyyymmdd>` qua `nextCode`; parcel `parcelstatus CREATED`, `currentfacilitycode NULL`, `finalfacilitycode NULL`; tracking CREATED; 201 `message: 'Đã tạo vận đơn <code>.'`.
  - `PATCH /api/shipments/:code` (editShipment; 4 trường người nhận).
  - `POST /api/shipments/:code/cancel` (cancelShipment).
  - `GET /api/parcels` (page `inventory`, lọc `status`, `facilitycode`, `q`) và `GET /api/parcels/:code` (kiện + tracking + trips + receipts + incidents trong phạm vi).
  - `GET /api/pickup-tasks` (page `pickups`; PICKUP chỉ task của mình; mỗi dòng có `parcelcodes[]`), `GET /api/pickup-tasks/:code`.
  - `POST /api/pickup-tasks { shipmentcode, assignedusercode, sourcefacilitycode, scheduledpickuptime? }` (createPickup), `POST /api/pickup-tasks/:code/result { pickupresult, note? }` (pickupResult), `POST /api/pickup-tasks/:code/handover` (pickupHandover; đặt `handoverat`).

- [ ] **Step 1: Viết test thất bại** `test/shipments.test.js`: `shop.an` danh sách chỉ có `shopcode = 'SHOP001'`; `shop.an` mở `VD20261208002` (SHOP002) → 404; `shop.an` tạo vận đơn với payload của `tests.mjs` → 201, mã kết thúc bằng `022`, kiện kết thúc bằng `023`, `shipmentstatus 'CREATED'`; SĐT `123` → 422; trùng `externalordercode` → 409; sửa vận đơn đã lấy (`VD20261208006`, shop SHOP001) → 409 `'Chỉ sửa vận đơn khi mọi kiện còn ở trạng thái mới tạo.'`; hủy `VD20261208001` → kiện CANCELLED, `shipmentstatus CANCELLED`; `GET /api/shipments?page=0&pageSize=100000` → 200 với `page 1`, `pageSize 100` (Review Focus 4); `GET /api/shipments/khong-ton-tai` → 404.
- [ ] **Step 2: Viết test thất bại** `test/pickups.test.js` (chuyển từ `tests.mjs`): `dieuphoi` createPickup `VD20261208001`/`U003`/`HN01` → kiện `PICKUP_ASSIGNED`; tạo lần nữa → 409; `layhang` result SUCCESS → kiện `PICKED_UP`; `layhang` handover → `handoverstatus 'HANDED_OVER'`; người khác (`shipper.hn`) gọi result → 403; createPickup với `U008` (không phải PICKUP) → 422 `'Nhân viên lấy không thuộc kho nguồn.'`.
- [ ] **Step 3:** Test → FAIL.
- [ ] **Step 4:** Viết routes/service (mỗi thao tác ghi trong `withTx`, khóa shipment/parcel/task bằng `FOR UPDATE`, gọi `audit`).
- [ ] **Step 5:** Test → PASS.
- [ ] **Step 6: Commit** `feat: add shipment and pickup endpoints`.

---

### Task 8: Kho và chuyến vận tải

**Files:**
- Create: `src/modules/warehouse/{routes,service}.js`, `src/modules/trips/{routes,service}.js`
- Test: `test/warehouse.test.js`, `test/trips.test.js`

**Interfaces:**
- Produces:
  - `GET /api/receipts` (page `warehouse`; theo phạm vi kiện hoặc `facilitycode` trong facilities của user), `GET /api/receipts/:code`.
  - `POST /api/receipts { parcelcode, facilitycode, reconciliationresult?, discrepancydescription?, actualweight? }` (receiptConfirm — chép đủ nhánh PICKED_UP/IN_TRANSIT/AT_TRANSIT_FACILITY/DELIVERY_FAILED và ghi `pickuptaskcode`/`tripcode` như `core.js:43–64`).
  - `POST /api/receipts/:code/resolve { resolution }` (resolveReceipt).
  - `POST /api/parcels/:code/sort { finalfacilitycode }` (sortParcel).
  - `POST /api/parcels/:code/receive-failed` (receiveFailedDelivery).
  - `GET /api/trips` (page `trips`; thấy chuyến có kho nguồn hoặc kho đích trong facilities, MANAGER thấy hết), `GET /api/trips/:code` (kèm `parcels[]` theo `position`, route, vehicle).
  - `POST /api/trips { routecode, vehiclecode, scheduleddeparture?, scheduledarrival? }` (createTrip), `POST /api/trips/:code/parcels { parcelcode }` (addTripParcel, kiểm tải trọng), `POST /api/trips/:code/load { parcelcode }`, `POST /api/trips/:code/depart`, `POST /api/trips/:code/arrive`, `POST /api/trips/:code/receive { parcelcode }`.

- [ ] **Step 1: Viết test thất bại** `test/warehouse.test.js`: chuẩn bị bằng API (createPickup → result → handover cho `VD20261208001`), rồi `kho.hcm` gọi receiptConfirm `K20261208001`/`HN01` → 404 `'Kho ngoài phạm vi của bạn.'` (ca từ chối bắt buộc "kho A nhận kiện ở kho B"); `kho.hn` nhận trước khi bàn giao → 409 `'Nhân viên lấy phải bàn giao đúng kho trước.'`; sau bàn giao → 201, kiện `AT_SOURCE_FACILITY`, pickup `handoverstatus 'CONFIRMED'`, phiếu có `pickuptaskcode`; receiptConfirm với `reconciliationresult 'MISSING'` trên kiện khác → kiện giữ trạng thái, resolve → kiện chuyển bước; sortParcel kho lạ `'XX01'` → 404.
- [ ] **Step 2: Viết test thất bại** `test/trips.test.js`: `dieuphoi` createTrip `RT004`/`XE003` → `PLANNED`; tạo chuyến thứ hai cho `XE003` → 409 `'Xe đang có chuyến hoạt động khác.'`; addTripParcel `K20261208004` (AT_SOURCE_FACILITY tại HN01) → `READY`; addTripParcel kiện đang có sự cố chặn luồng (`K20261208017`) → 409; `kho.hn` load → `LOADED`; depart → kiện `IN_TRANSIT` có tracking `tripcode`; `kho.hcm` arrive → `ARRIVED`; `kho.hcm` receive → kiện `AT_DESTINATION` (final = HCM01), có phiếu nhận `tripcode` = mã chuyến; receive lần hai → 409.
- [ ] **Step 3:** Test → FAIL.
- [ ] **Step 4:** Viết routes/service.
- [ ] **Step 5:** Test → PASS.
- [ ] **Step 6: Commit** `feat: add warehouse receipt and trip endpoints`.

---

### Task 9: Giao hàng, hoàn hàng, sự cố (kèm tự ghi COD)

**Files:**
- Create: `src/modules/deliveries/{routes,service}.js`, `src/modules/returns/{routes,service}.js`, `src/modules/incidents/{routes,service}.js`, `src/modules/finance/cod.js` (chỉ `recordCodAfterDelivery`)
- Test: `test/deliveries.test.js`, `test/returns.test.js`, `test/incidents.test.js`

**Interfaces:**
- Produces:
  - `recordCodAfterDelivery(client, { shipmentcode, task, attempt }) → Promise<cod|null>`: như `codAfterDelivery` — chỉ khi `shipmentstatus = 'DELIVERED'`, `codamount > 0`, chưa có COD; `amountcollected` = tổng tiền các lần giao SUCCESS của vận đơn; `collectionstatus` COLLECTED/PARTIALLY_COLLECTED; mã `COD###`. Gọi lặp với cùng dữ liệu trả COD cũ (không ghi trùng).
  - `GET /api/delivery-tasks` (page `deliveries`; SHIPPER chỉ của mình), `GET /api/delivery-tasks/:code` (kèm attempts).
  - `POST /api/delivery-tasks { parcelcode, shipperusercode }` (assignDelivery), `POST /api/delivery-tasks/:code/reassign { shipperusercode }`, `POST /api/delivery-tasks/:code/attempts { deliveryresult, amountcollected, deliveryproof?, failurereason?, note?, collectionmethod? }` (deliveryResult). Thêm kiểm tra (lệch `core.js`, ghi deviations): tổng tiền đã thu + `amountcollected` > `codamount` → 422 `'Tiền thực thu vượt số COD phải thu.'`.
  - `GET /api/returns` (page `returns`), `GET /api/returns/:code` (kèm handovers).
  - `POST /api/returns { parcelcode, returnreason, returnfacilitycode?, returnaddress?, returnfee?, returnfeepayer? }` (createReturn), `POST /api/returns/:code/decide { decision: 'APPROVED'|'REJECTED' }`, `POST /api/returns/:code/depart`, `POST /api/returns/:code/receive`, `POST /api/returns/:code/handover { handoverstatus, receivedbyname, receivedbyphone?, handoverproof? }`.
  - `GET /api/incidents` (page `incidents`), `GET /api/incidents/:code`, `POST /api/incidents { parcelcode, incidenttype?, description, assignedusercode?, blocksflow? }`, `PATCH /api/incidents/:code { incidentstatus, resolution? }`.

- [ ] **Step 1: Viết test thất bại** `test/deliveries.test.js` (chuyển từ `tests.mjs`): `dieuphoi` assign `K20261208011` → 409 (đang có yêu cầu hoàn); đặt `codamount` của `VD20261208020` = 100000 bằng SQL, assign `K20261208021` cho `U008`, `shipper.hn` giao SUCCESS thu 99999 → 422 `'Thu COD thiếu không thể xác nhận giao thành công cho toàn bộ vận đơn.'`, thu 100000 → vận đơn `DELIVERED`, đúng 1 COD `amountcollected 100000`; thu 100001 trên vận đơn khác → 422 (Review Focus 1); luồng `K20261208007`: giao FAILED → `DELIVERY_FAILED`, assign lại → 409, `kho.hcm` receive-failed → `AT_DESTINATION`, assign lại → giao SUCCESS thu 375000 → 1 COD; `shipper.hn` gửi kết quả cho nhiệm vụ của `U007` → 404 (ca từ chối bắt buộc); hai `POST /api/delivery-tasks` đồng thời cho cùng kiện `K20261208019` (`Promise.all`) → một 201, một 409, DB có đúng 1 task hoạt động (Review Focus 2).
- [ ] **Step 2: Viết test thất bại** `test/returns.test.js`: `quantri` decide `HH001` → 403; `quanly` approve → kiện `RETURN_APPROVED`; `dieuphoi` depart → `RETURN_IN_TRANSIT`; `kho.hn` receive → `AT_RETURN_FACILITY`; handover REJECTED → yêu cầu vẫn `AT_RETURN_FACILITY`, có biên bản REJECTED; handover CONFIRMED → yêu cầu `COMPLETED`, kiện `RETURNED`, `shipmentstatus RETURNED`; createReturn khi kiện không ở `AT_DESTINATION` → 409.
- [ ] **Step 3: Viết test thất bại** `test/incidents.test.js`: `kho.hn` báo sự cố kiện ở HN01 → 201 `OPEN`; báo cho kiện ở HCM01 → 404; cập nhật `RESOLVED` không có `resolution` → 422; cập nhật `RESOLVED` có resolution → đặt `resolvedbyusercode`; cập nhật sự cố `CLOSED` → 409.
- [ ] **Step 4:** Test → FAIL.
- [ ] **Step 5:** Viết routes/service. `assignDelivery` khóa kiện `FOR UPDATE` trước khi kiểm task hoạt động; index unique một phần trên `delivery_tasks` là chốt chặn cuối (lỗi `23505` → 409).
- [ ] **Step 6:** Test → PASS.
- [ ] **Step 7: Commit** `feat: add delivery, return and incident endpoints with COD capture`.

---

### Task 10: COD, nộp tiền, đối soát và idempotency

**Files:**
- Create: `src/middleware/idempotency.js`, `src/modules/finance/routes.js`, `src/modules/finance/cash.js`, `src/modules/finance/settlements.js`; Modify: `src/modules/finance/cod.js` (thêm danh sách)
- Test: `test/finance.test.js`

**Interfaces:**
- Produces:
  - `idempotent(operation)` middleware: header `Idempotency-Key` (tùy chọn). Có khóa: băm SHA-256 thân yêu cầu; nếu `(usercode, operation, key)` đã có cùng hash → trả lại `status`+`response` đã lưu; khác hash → 409 `'Mã yêu cầu đã dùng với dữ liệu khác.'`; chưa có → chạy handler rồi lưu kết quả 2xx.
  - `GET /api/cod` (page `cod`; SHIPPER chỉ của mình), `GET /api/cod/:code` (kèm phân bổ nộp tiền và số còn phải nộp `outstanding`).
  - `GET /api/cash-handovers` (page `cash`; SHIPPER chỉ của mình), `GET /api/cash-handovers/:code` (kèm `details[]`).
  - `POST /api/cash-handovers { codtransactioncode, amountsubmitted }` (createCash; `idempotent('createCash')`; khóa dòng COD `FOR UPDATE`).
  - `POST /api/cash-handovers/:code/confirm` (confirmCash; `idempotent('confirmCash')`; đặt `confirmedat`).
  - `GET /api/settlements` (page `settlements`; SHOP chỉ shop của mình), `GET /api/settlements/:code` (kèm `details[]` và tổng).
  - `POST /api/settlements { shopcode, settlementperiod?, shipmentcodes: string[] | "a,b" }` (createSettlement; `idempotent('createSettlement')`; tính khấu trừ như `core.js:246–261`; lưu tổng + `includedamount`).
  - `POST /api/settlements/:code/submit`, `POST /api/settlements/:code/approve` (`idempotent('approveSettlement')`; chèn `settlement_locks` cho mọi vận đơn trong cùng giao dịch — trùng → 409 `'Một vận đơn đã nằm trong đợt đối soát khác đã chốt.'`), `POST /api/settlements/:code/dispute { reason }`, `POST /api/settlements/:code/paid`.

- [ ] **Step 1: Viết test thất bại** `test/finance.test.js`: `shipper.hcm` createCash `COD009` → 409 `'Giao dịch COD này đã được phân bổ đủ.'` (đã nộp đủ trong seed); `shipper.hn` createCash `COD018` → 404 (không thuộc mình); `ketoan` confirm `NT002` → `DISCREPANCY`, confirm lại → 409; createCash cùng `Idempotency-Key` hai lần (sau khi tạo COD mới bằng luồng giao ở helper) → cùng `cashhandovercode`, DB chỉ 1 phiếu; cùng khóa khác thân → 409; `ketoan` createSettlement `SHOP001`/`['VD20261208021']` → `details[0].codtransactioncode === null`, `totalcod 0`, `shopreceivable 25000`; createSettlement với vận đơn chưa giao (`VD20261208001`) → 409 `'VD20261208001 chưa hoàn tất giao để đối soát.'`; `shop.an` (SHOP001) mở `DS002` (thuộc SHOP003) → 404 (ca từ chối bắt buộc); submit → approve (`quanly`) → `APPROVED`, có `settlement_locks`; tạo đợt thứ hai chứa cùng vận đơn, submit, approve → 409; paid → `PAID`, `amountpaid = amountpayable`; `shipper.hcm` sau khi admin tắt quyền `cod` → `GET /api/cod` 403.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3:** Viết middleware và services.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Commit** `feat: add COD, cash handover and settlement endpoints`.

---

### Task 11: Dashboard, báo cáo, tra cứu công khai

**Files:**
- Create: `src/lib/snapshot.js`, `src/modules/reports/{routes,dashboard,reports,tracking}.js`
- Test: `test/reports.test.js`

**Interfaces:**
- Produces:
  - `loadSnapshot(client) → state` cùng dạng `createSeed()` (users dạng `DEMO_USERS`, `pickupTasks[].parcelcodes`, `trips[].parcels`, `cashHandovers[].details`, `settlements[].details`, `rolePermissions` dựng từ `role_permissions` so với `PAGE_ACCESS` (thiếu dòng → `false`)).
  - `dashboardData(state, user, filters)` chép từ `fami-ship/dist/dashboard.js` (thay `canView` bằng bản đồng bộ đọc `state.rolePermissions`; `statuses` Map đổi thành object khi trả JSON).
  - `GET /api/dashboard?from&to&shop&facility&status` (page `overview`) → kết quả `dashboardData` (bỏ mảng `shipments`/`parcels` lớn, giữ `metrics`, `finance`, `series`, `distribution`, `queue`, `stocks`, `activity`, `choices`).
  - `GET /api/reports/summary` (page `reports`) → chỉ tiêu như `reportsPage()`: `shipments`, `delivered`, `returnedParcels`, `inventoryParcels`, `codCollected`, `cashSubmitted`, `cashConfirmedCount`, `settlementCount`, `settlementApprovedCount`, `settlementPaidAmount`, `parcelStatusDistribution`; DISPATCH không nhận phần tài chính (đặt `null`).
  - `GET /api/public/tracking/:code` (không cần đăng nhập; nhận mã vận đơn hoặc mã kiện) → `{ shipmentcode, shipmentstatus, deliveryprovincecode, parcels: [{parcelcode, parcelstatus}], events: [tracking ispublic=true, sắp theo thời gian; chỉ eventtype, newstatus, occurredat, facilitycode, note] }`; không trả tên/SĐT/địa chỉ; không thấy → 404 `'Không tìm thấy vận đơn.'`.

- [ ] **Step 1: Viết test thất bại** `test/reports.test.js`: `quanly` `GET /api/dashboard` → `metrics.total = 21`; `shop.an` → `metrics.total` bằng số vận đơn SHOP001 trong `createSeed()`, `finance === null`; `ketoan` summary → `codCollected` = tổng `amountcollected` của 2 COD seed; `dieuphoi` summary → `codCollected === null`; `GET /api/public/tracking/VD20261208017` (LOST) không chứa sự kiện `ispublic=false` và không có trường `receiverphone`; `GET /api/public/tracking/K20261208009` trả đúng vận đơn `VD20261208009`; mã lạ → 404.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3:** Viết snapshot, dashboard, reports, tracking.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Commit** `feat: add dashboard, reports and public tracking`.

---

### Task 12: Luồng đầu-cuối, tài liệu API, ghi chú lệch, README

**Files:**
- Create: `test/e2e.test.js`, `docs/api.md`, `docs/deviations.md`, `README.md`

**Interfaces:**
- Consumes: mọi endpoint ở Task 5–11.

- [ ] **Step 1: Viết test** `test/e2e.test.js` — một luồng liền mạch chỉ qua API: `shop.an` tạo vận đơn COD 200000 (giao HCM) → `dieuphoi` createPickup → `layhang` result + handover → `kho.hn` receipt → `dieuphoi` sort `HCM01`, createTrip `RT004`, addTripParcel → `kho.hn` load, depart → `kho.hcm` arrive, receive → `dieuphoi` assign `U007` → `shipper.hcm` giao SUCCESS 200000 → có COD → `shipper.hcm` createCash 200000 → `ketoan` confirm `CONFIRMED` → `ketoan` createSettlement → submit → `quanly` approve → `ketoan` paid. Sau mỗi bước kiểm `parcelstatus`/trạng thái chính; cuối cùng `GET /api/public/tracking/<mã>` có ≥ 7 sự kiện công khai.
- [ ] **Step 2:** Chạy `npm test -- test/e2e.test.js` → PASS (nếu FAIL, sửa ở module tương ứng, không sửa test cho khớp lỗi).
- [ ] **Step 3:** Viết `docs/api.md`: bảng mọi endpoint (method, path, vai trò/page, thân yêu cầu, phản hồi, lỗi chính) + ánh xạ `perform()` action → endpoint (để frontend nối vào).
- [ ] **Step 4:** Viết `docs/deviations.md`: (1) `warehouse_receipts` cho phép cả hai nguồn NULL vì nhận lại sau giao lỗi/nhận hoàn trong demo (chương 6.2); (2) tên cột chuyến theo app (`scheduleddeparture`…) thay vì `scheduleddeparturetime`; (3) `service_areas` dùng mã tỉnh làm mã vùng; (4) createCash nhận một COD mỗi phiếu như `core.js` (tài liệu API cho phép nhiều); (5) chặn `amountcollected` vượt COD; (6) quyền trang lưu bằng `role_permissions` với mã `page:<tên>`; (7) mọi điểm lệch khác phát hiện khi làm.
- [ ] **Step 5:** Viết `README.md` (tiếng Việt): yêu cầu (Node ≥ 20, Docker), `docker compose up -d db`, `cp .env.example .env`, `npm install`, `npm run db:reset`, `npm run dev`, `npm test`; bảng 11 tài khoản demo (username, vai trò, phạm vi; mật khẩu `demo123`); ví dụ `curl` đăng nhập và gọi `GET /api/shipments`.
- [ ] **Step 6:** Chạy toàn bộ `npm test` → mọi test PASS; ghi số test.
- [ ] **Step 7: Commit** `docs: add API reference, deviations and README; e2e flow test`.
