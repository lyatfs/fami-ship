# FAMI Ship API

Tiền tố `/api`. Thân yêu cầu và phản hồi là JSON; tên trường giữ đúng tên trong app (`shipmentcode`, `parcelstatus`…). Tiền là số nguyên đồng, thời điểm là chuỗi ISO.

Xem [hướng dẫn cước, KPI, phân trang và thanh toán mô phỏng](operations.md).

## Quy ước

- **Xác thực:** `Authorization: Bearer <token>` lấy từ `POST /api/auth/login`. Mọi endpoint cần đăng nhập trừ `login`, `logout`, `health` và tra cứu công khai.
- **Thành công:** `{ "data": ..., "message": "..." }`. Danh sách: `{ "data": [...], "page", "pageSize", "total" }`.
- **Lỗi:** `{ "error": { "code", "message", "traceId" } }`. `401` chưa đăng nhập/phiên hết hiệu lực · `403` sai vai trò hoặc không có quyền phân hệ · `404` không tồn tại hoặc ngoài phạm vi · `409` sai trạng thái/trùng · `422` dữ liệu không hợp lệ.
- **Danh sách** nhận `page` (≥1), `pageSize` (1–100, mặc định 20), `q`, `status`, và tùy endpoint `from`, `to` (YYYY-MM-DD giờ VN), `shopcode`, `facilitycode`.
- **Chống gửi trùng.** Mọi lần xác nhận trên web gửi `Idempotency-Key`. API tạo vận đơn bắt buộc có khóa nếu gửi `quoteid`. Các tích hợp cũ chưa gửi báo giá vẫn gọi được, nhưng gửi thiếu khóa có thể tạo trùng.
- **Giới hạn đầu vào.** JSON quá 1 MB trả 413. Mỗi tiến trình đếm riêng số lần thất bại trong một phút. Đăng nhập giới hạn 30 lần/IP và 10 lần/tên đăng nhập. Tra cứu công khai giới hạn 60 lần/IP và 20 lần/mã. Khi vượt ngưỡng, API trả 429 kèm `Retry-After`. Đổi ngưỡng qua `LOGIN_IP_RPM`, `LOGIN_ACCOUNT_RPM`, `TRACKING_IP_RPM` và `TRACKING_CODE_RPM`. Khi chạy nhiều tiến trình hoặc qua proxy, kiểm tra IP mà API thực nhận và đặt thêm giới hạn tập trung.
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
| PUT | `/shops/:code` | ADMIN: tạo hoặc cập nhật Shop |
| PUT | `/facilities/:code`, `/service-areas/:code`, `/routes/:code`, `/vehicles/:code` | ADMIN hoặc DISPATCH trong phạm vi: tạo/cập nhật danh mục |

## Trợ lý điền vận đơn

Đăng nhập tài khoản Shop, mở Chopper và nhập mô tả đơn. Chopper tự mở biểu mẫu khi đọc được thông tin, điền các ô và hỏi tiếp phần còn thiếu. Bạn cũng có thể chọn **Tạo vận đơn** để nhập tay. Đóng biểu mẫu sẽ xóa bản nháp và đoạn chat. Chỉ nút **Xác nhận tạo vận đơn** mới lưu đơn. Tài khoản Quản lý không có quyền tạo đơn.

`GET /ai/status` yêu cầu đăng nhập, trả về `data.eligible`, `available`, `manualEntryAllowed`, `code` và `retryAt` (thời gian ISO hoặc `null`). Trường `provider` cho biết `fake`, `openai` hoặc `gemini` nếu có. API đọc cấu hình và hạn mức đã lưu, không gọi Gemini hay xác minh khóa với Google. Khi AI tắt hoặc hết hạn mức, Shop đủ quyền vẫn có thể nhập tay.

`GET /workspace` giữ nguyên dữ liệu nghiệp vụ và phân trang. `data.features.aiShipment` cho biết trợ lý có sẵn cho Shop hiện tại hay không. `data.features.aiShipmentDemo` bật nhãn mô phỏng khi dùng bộ đọc giả. Chỉ Shop đang hoạt động và có quyền `shipments` mới dùng được.

`POST /ai/shipment-draft` nhận `text` từ 1–1.000 ký tự và `context` tùy chọn. Chatbot gửi `{ "text": "Tạo đơn", "context": {} }` để bắt đầu. Mỗi lượt tiếp theo gửi câu trả lời mới trong `text` và các giá trị đã nhận trong `context`. Chỉ sáu trường của biểu mẫu Shop được phép có trong `context`. Không gửi mã Shop, thông tin người gửi hay khóa chống trùng. API chỉ tạo bản nháp.

Đọc `data.question` để hỏi lại và `data.nextField` để biết ô còn thiếu. Khi đủ thông tin, cả hai bằng `null`. Câu trả lời "0" hoặc "không thu hộ" xác nhận đơn không thu COD. Khi Chopper hỏi riêng số tiền, "1tr2" được hiểu là 1.200.000 đồng. Giá hàng không tự chuyển thành COD. Trong chế độ mô phỏng, có thể dùng câu mẫu hoặc ngăn cách các thông tin bằng dấu phẩy. Câu trả lời chỉ tồn tại trong phiên biểu mẫu hiện tại.

Thiếu `context` tương đương `context: {}`. API vẫn chấp nhận yêu cầu cũ chỉ có `{ "text": "..." }` với kết quả trích xuất như sau.

```json
{
  "data": {
    "version": 1,
    "status": "DRAFT",
    "fields": { "receivername": "An", "parceldescription": "1 áo", "weight": 0.5 },
    "issues": [{ "field": "codamount", "code": "COD_UNKNOWN", "message": "Xác nhận số tiền COD bằng đồng hoặc nhập 0 nếu không thu hộ." }]
  }
}
```

- Phản hồi `reset: true` mở đơn mới, xóa sáu ô và dấu sửa tay của lượt trước. `explicit` liệt kê những ô được yêu cầu sửa rõ ràng. Nếu người dùng sửa tay trong lúc chờ, giữ giá trị vừa nhập.
- Truyền lại `turn` dưới dạng `context: { fields, ...turn }`. Khi có `issues[].blocking`, yêu cầu sửa ô hoặc trả lời “giữ nguyên”. `review: true` chỉ nhắc kiểm tra, chưa tạo vận đơn. `NOT_APPLIED` liệt kê thông tin chưa được ghi. `history` tối đa 12 tin, mỗi tin 1.000 ký tự, không dùng làm ngữ cảnh và trả cảnh báo `HISTORY_IGNORED`.
- Chỉ điền giá trị hợp lệ có trong `fields`. Tiền tính bằng đồng, cân nặng bằng kg, kích thước bằng cm. Mã và số điện thoại là chuỗi. `districtChoices` nếu có nằm cạnh `fields`, gồm tối đa ba mục `{ code, name }` để người dùng chọn.
- `SPLIT_REQUIRED` và `UNSUPPORTED` trả `fields: {}`. Hiện thông báo trong `issues` rồi cho nhập lại hoặc nhập tay. Không tự gửi lại khi hủy hoặc lỗi.
- 401, 403, 404 và 409 lần lượt chỉ mất phiên, thiếu quyền, thiếu liên kết và shop ngừng hoạt động. 422 báo câu sai. 429 có `Retry-After` theo giây. 502 báo kết quả không hợp lệ, 503 báo tắt AI, hết hạn mức hoặc dịch vụ gián đoạn, 504 báo quá thời gian. Mọi trường hợp vẫn có thể mở form thủ công theo quyền hiện hành.

### Kiểm thử linh vật trên trình duyệt

Chạy `npm ci` ở thư mục gốc và trong `backend`. Từ thư mục gốc, chạy `npx playwright install chromium` hoặc đặt `PLAYWRIGHT_CHROMIUM_EXECUTABLE` trỏ đến Chromium có sẵn. Đặt biến môi trường `TEST_DATABASE_URL` tới PostgreSQL riêng có tên kết thúc bằng `_test`, sau đó chạy `npm run test:ai-ui`. **Bộ kiểm thử đặt lại dữ liệu trong cơ sở dữ liệu này.** Bài kiểm thử dùng API thật và mô phỏng phản hồi của nhà cung cấp. Đặt `AI_SCREENSHOTS` nếu cần lưu ảnh vào một thư mục riêng.

Để kiểm thử trình duyệt với Gemini thật, dùng một cơ sở dữ liệu PostgreSQL cục bộ riêng và đặt `TEST_DATABASE_URL` trỏ đến cơ sở dữ liệu có tên kết thúc bằng `_live_test`. Đặt `GEMINI_API_KEY` trong môi trường hoặc `backend/.env`. Từ thư mục gốc chạy `npm run test:ai-live`. **Bài kiểm thử sẽ xóa và nạp lại dữ liệu mẫu trong cơ sở dữ liệu thử, đồng thời dùng hạn mức Gemini.** Bài kiểm tra nhập đơn trên máy tính, đổi COD, hủy đơn, nhập tiếp trên màn hình điện thoại, xác nhận và tải lại trang.

### Chạy thử trong thư mục backend

Chạy `npm ci` và `npm run db:migrate` trên DB phát triển. Đặt `AI_SHIPMENT_ENABLED=true`, `AI_PROVIDER=fake` trong cấu hình server rồi khởi động lại. Dùng dữ liệu hư cấu và tài khoản shop thử. Chế độ giả lập có bốn câu để kiểm tra.

| Câu | Kết quả |
| --- | --- |
| Gửi cho Nguyễn Văn An, 0987654321, 175 Ngõ Quỳnh, Hà Nội, 2 chiếc áo, nặng 500g, thu hộ 450k. | Điền đủ 6 ô khi danh mục hỗ trợ địa chỉ Hà Nội |
| Gửi An 1 áo, giá 450k, nặng 500g | Điền 3 ô, hỏi điện thoại, địa chỉ và khoản thu hộ |
| Gửi An và Bình ở hai địa chỉ | SPLIT_REQUIRED |
| Thử quá thời gian | 504 |

### Khóa riêng của tài khoản Shop

Sau khi cập nhật cơ sở dữ liệu bằng `npm run db:migrate`, có thể bật chế độ [khóa riêng](ai/KHOA_RIENG_VA_CHAY_LOCAL.md) bằng `npm run ai:setup` và khởi động lại backend. Chế độ này yêu cầu Shop đang hoạt động, có quyền tạo vận đơn.

- `GET /ai/status` trả thêm `keyMode: "user"` và `credential` gồm `configured`, `lastFour`, `updatedAt`. Thiếu khóa sẽ trả mã `AI_KEY_REQUIRED`.
- `PUT /ai/credential` nhận `{"provider":"gemini","apiKey":"..."}` hoặc `{"provider":"openai","apiKey":"..."}` và lưu khóa đã mã hóa cho người đăng nhập. Phản hồi chỉ chứa thông tin trạng thái khóa. Lưu khóa không gọi Gemini.
- `DELETE /ai/credential` xóa khóa của người đăng nhập, giữ trạng thái hạn mức. Nếu thiếu khóa, API tạo bản nháp trả 422 và không chuyển sang khóa máy chủ.

### Bật Gemini bằng khóa chung trên máy chạy backend

Mặc định trợ lý tắt. Để bật, chỉ người vận hành backend cần đặt các giá trị sau trong `backend/.env` hoặc môi trường của dịch vụ và cấp thêm `GEMINI_API_KEY` riêng trên máy chủ. Khởi động lại backend sau khi thay đổi.

```dotenv
AI_SHIPMENT_ENABLED=true
AI_PROVIDER=gemini
AI_KEY_MODE=server
GEMINI_MODEL=gemini-3.5-flash-lite
AI_TIMEOUT_MS=30000
```

Thiếu khóa sẽ tắt trợ lý. Chỉ dùng `AI_PROVIDER=fake` khi muốn chạy các câu mẫu. Nếu bỏ trống `GEMINI_MODEL`, backend vẫn đọc biến cũ `AI_MODEL`. Thời gian chờ mặc định 30 giây và được giới hạn trong khoảng 10–60 giây. Hạn mức mỗi tiến trình mặc định là 10 lượt/phút/người và 30 lượt/phút/shop.

Đăng nhập Shop, mở Chopper, kiểm tra trạng thái và gửi một câu mẫu để xác nhận có bản nháp. Không cần lưu vận đơn. Chỉ dùng dữ liệu hư cấu khi thử vì tên và địa chỉ vẫn có thể gửi đến nhà cung cấp sau khi che số điện thoại. Những người [dùng chung backend](../../README.md#dùng-backend-fami-ship-của-nhóm) không cần sao chép khóa về máy.

**Hạn mức và cấu hình.** Áp dụng cả `016_ai_leases.sql` và `016b_chopper_fixes.sql` bằng `npm run db:migrate` trong thư mục backend. Các tiến trình chia sẻ hạn mức PostgreSQL. `AI_MAX_CONCURRENCY=1` giữ một lượt gọi đồng thời cho mỗi nhà cung cấp dùng khóa chung hoặc mỗi khóa cá nhân. Có thể tăng sau khi kiểm tra hạn mức. Lời gọi từ xa không giữ giao dịch. Chỗ bị bỏ dở tự hết hạn sau thời gian chờ cộng 15 giây.

- Mặc định mỗi người có thể gửi 60 tin/phút (`AI_HTTP_RPM`). Chỉ lượt gọi mô hình mới tính vào `AI_USER_RPM` và `AI_SHOP_RPM` trong PostgreSQL. Các lượt xử lý cục bộ không trừ hai hạn mức này.
- Ưu tiên `Retry-After` khi có. Nếu thiếu, 429 thông thường chờ 60 giây, hạn mức ngày Gemini chờ tới nửa đêm tại Los Angeles. Khi hết tín dụng, chờ 15 phút rồi cho một lượt kiểm tra. Có thể bật `AI_FALLBACK_ON_5XX=true` để thử quy tắc cục bộ khi quá hạn hoặc gặp lỗi máy chủ của nhà cung cấp. Mặc định tắt.
- OpenAI dùng `gpt-6-luna` nếu chưa đặt `OPENAI_MODEL`. Cấu hình đang đặt tường minh sẽ được giữ nguyên. Xem [lịch hỗ trợ của OpenAI](https://developers.openai.com/api/docs/deprecations).
- Khi đổi khóa mã hóa, tăng `AI_KEY_VERSION`, đặt khóa mới ở `AI_KEY_ENCRYPTION_KEY` và cung cấp khóa giải mã cũ ở `AI_PREVIOUS_KEYS` theo dạng `phiên_bản:hex`, phân cách bằng dấu phẩy. Khóa cá nhân được mã hóa lại khi đọc. Chỉ bỏ khóa cũ sau khi kiểm tra không còn dòng phụ thuộc vào phiên bản đó. Không ghi các giá trị bí mật vào Git.

Các tài liệu bàn giao trong `docs/ai/` ghi lại kết quả bộ trích xuất độc lập của Sáng trước khi tích hợp. Cấu hình `AI_QUOTA_STATE_PATH` chỉ dành cho chạy bộ trích xuất độc lập trên một máy. API dùng bảng `ai_quota` và không cần tệp trạng thái.

### Xác nhận và gửi lại

1. Gọi `POST /shipments/quote` với `receiveraddress`, `weight`. Hiển thị số tiền, hạn giao và lưu `quoteid` cho lần xác nhận. Báo giá thuộc người dùng và Shop hiện tại, có hiệu lực 15 phút. Nếu thông tin tính cước thay đổi, lấy báo giá mới. Hết hạn hoặc đã dùng thì nhận 409.
2. Khi Shop bấm xác nhận, gửi `quoteid` cùng sáu trường và `Idempotency-Key`. Web lưu riêng mã yêu cầu chưa rõ kết quả trong trình duyệt. Nếu bị gián đoạn, web hỏi `GET /shipments/attempts/:key` trước khi gửi tiếp. Nếu đã tạo đơn, mở đơn cũ và thông báo các sửa đổi sau đó chưa được lưu. Khi chưa có kết quả, dùng lại đúng khóa để tránh chạy đua với yêu cầu trước.
3. Ví dụ dưới đây là phần dữ liệu của đơn không thu hộ. Web bổ sung mã báo giá do máy chủ trả về.

```json
{
  "receivername": "An",
  "receiverphone": "0987654321",
  "receiveraddress": "175 Ngõ Quỳnh, Hai Bà Trưng, Hà Nội",
  "parceldescription": "2 chiếc áo",
  "weight": 0.5,
  "codamount": 0
}
```

Backend lấy tên liên hệ, số điện thoại và địa chỉ lấy mặc định từ hồ sơ Shop đang đăng nhập. Địa chỉ phải có chi tiết giao hàng và thuộc vùng đang hoạt động. Có thể ánh xạ tên phường/xã đầy đủ vào mã vùng cũ bằng bảng `service_area_wards`. `validfrom` gồm ngày bắt đầu, `validuntil` không gồm ngày kết thúc, tính theo giờ Việt Nam. Tên trùng nhiều vùng phải được làm rõ. Không tự động thay đổi vùng tính cước. Nếu vùng bao phủ toàn tỉnh, không cần mã quận. Thiếu hồ sơ hoặc không xác định được vùng sẽ trả 422. Shop trả phí, giá trị khai báo mặc định bằng 0. Các tích hợp cũ gửi đầy đủ thông tin và cả ba kích thước vẫn được hỗ trợ.

Tạo `Idempotency-Key` mới cho lần xác nhận đầu, nên dùng UUID. Khi mất phản hồi, gửi lại cùng khóa, cùng dữ liệu và kiểu giá trị. Từ bản vá này, thứ tự thuộc tính không làm đổi mã băm. Giữ thứ tự cũ khi phát lại khóa lưu từ trước bản vá. Không gửi khóa thì không có bảo đảm chống trùng. Hiện khóa có hiệu lực khi bản ghi còn trong DB, chưa có lịch dọn.

Cùng người, khóa và dữ liệu trả 201 với chi tiết hiện tại sau khi kiểm lại quyền và shop. Đổi nội dung trả 409. Đổi phạm vi shop có thể trả 404. Chỉ mã vận đơn được lưu trong phản hồi chống trùng. Mã đơn ngoài phải duy nhất trong shop nếu có.

Với tích hợp cũ có kích thước, nhập đủ cả hai cặp mã tỉnh và khu vực. Hệ thống kiểm vùng lấy và giao đang hoạt động. Nếu chỉ có dữ liệu cấp tỉnh, nhập tay mã khu vực đã kiểm tra. COD và khai giá phải có giá trị nguyên không âm, kể cả 0. Trần COD tạm dùng là 99.999.999 đ. Điện thoại nhận số di động và máy bàn Việt Nam. Chat làm tròn khối lượng lên bậc 10 g trước khi hiển thị để xác nhận. Khối lượng tối thiểu 0,01 kg theo bước 0,01. Kích thước là số nguyên dương theo cm.

Chạy `npm test` trong backend với `TEST_DATABASE_URL` trỏ tới DB riêng có tên kết thúc bằng `_test` và khác tên DB chính. Bộ test xóa lược đồ public của DB kiểm thử.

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
| GET | `/dashboard?from&to&shop&facility&status` | overview | Chỉ tiêu tổng hợp bằng SQL trong `metrics`, biểu đồ, công việc và hoạt động gần đây |
| GET | `/reports/summary?from&to` | reports | Chỉ tiêu trang Báo cáo; số tài chính `null` nếu không được xem COD |
| GET | `/workspace?after&limit` | đã đăng nhập | Theo phạm vi tài khoản, đọc tiếp bằng `data.next` |
| POST | `/public/tracking` | không cần đăng nhập | `{ code, receiverphone }`; chỉ sự kiện công khai, không có thông tin cá nhân |
| GET | `/users` | ADMIN; DISPATCH với `?role=PICKUP\|SHIPPER` | |
| GET | `/roles` | ADMIN | `baseline` và `pages` đang bật theo vai trò |

## Thao tác ghi — ánh xạ từ `perform(action, payload)`

Thân yêu cầu dùng đúng tên trường payload của app. Mã trên đường dẫn thay cho trường mã trong payload.

| `perform()` action | Method & path | Vai trò | Thân yêu cầu |
| --- | --- | --- | --- |
| estimateShipment | POST `/shipments/quote` | SHOP | receiveraddress, weight (kg) |
| createShipment | POST `/shipments` (idem) | SHOP | receivername, receiverphone, receiveraddress, parceldescription, weight (kg), codamount (đồng) |
| editShipment | PATCH `/shipments/:code` | SHOP | receivername, receiverphone, receiveraddress. Đơn cũ có thể kèm receiverprovincecode, receiverdistrictcode, deliveryaddress |
| cancelShipment | POST `/shipments/:code/cancel` | SHOP | — |
| createPickup | POST `/pickup-tasks` | DISPATCH | shipmentcode, assignedusercode, sourcefacilitycode, scheduledpickuptime? |
| pickupResult | POST `/pickup-tasks/:code/result` | PICKUP | `parcels: [{ parcelcode, pickupresult, note? }]`; lưu kết quả từng kiện |
| pickupHandover | POST `/pickup-tasks/:code/handover` | PICKUP | — |
| receiptConfirm | POST `/receipts` | WAREHOUSE | parcelcode, facilitycode, đúng một trong pickuptaskcode/tripcode; kết quả đối chiếu, tình trạng, số đo? |
| closeReceivingSession | POST `/receipts/close-session` | WAREHOUSE | facilitycode và một nguồn; ghi MISSING cho kiện chưa kiểm đếm |
| resolveReceipt | POST `/receipts/:code/resolve` | WAREHOUSE, MANAGER | resolution, reconciliationresult?, parcelcode? |
| sortParcel | POST `/parcels/:code/sort` | WAREHOUSE, DISPATCH | storagelocation?; kho đích và chặng tự xác định từ vùng phục vụ/tuyến |
| recordMeasurements | POST `/parcels/:code/measure` | WAREHOUSE | actualweight, actuallength, actualwidth, actualheight |
| releaseHeldParcel | POST `/parcels/:code/release` | WAREHOUSE | Giải phóng kiện sau khi sự cố chặn đã xử lý |
| receiveFailedDelivery | POST `/parcels/:code/receive-failed` | WAREHOUSE | — |
| createTrip | POST `/trips` | DISPATCH | routecode, vehiclecode, scheduleddeparture?, scheduledarrival? |
| addTripParcel | POST `/trips/:code/parcels` | DISPATCH | parcelcode |
| tripReady | POST `/trips/:code/ready` | DISPATCH | Chốt danh sách kiện |
| tripLoad | POST `/trips/:code/load` | WAREHOUSE | parcelcode |
| tripUnload | POST `/trips/:code/unload` | WAREHOUSE | parcelcode, reason |
| removeTripParcel | POST `/trips/:code/remove-parcel` | DISPATCH | parcelcode, reason |
| cancelTrip | POST `/trips/:code/cancel` | DISPATCH | reason |
| tripDepart | POST `/trips/:code/depart` | WAREHOUSE, DISPATCH | — |
| tripArrive | POST `/trips/:code/arrive` | WAREHOUSE, DISPATCH | — |
| tripReceive | POST `/trips/:code/receive` | WAREHOUSE | parcelcode |
| assignDelivery | POST `/delivery-tasks` | DISPATCH | parcelcode, shipperusercode |
| reassignDelivery | POST `/delivery-tasks/:code/reassign` | DISPATCH | shipperusercode |
| startDelivery | POST `/delivery-tasks/:code/start` | SHIPPER | — |
| cancelDelivery | POST `/delivery-tasks/:code/cancel` | DISPATCH | Chỉ nhiệm vụ chưa bắt đầu |
| deliveryResult | POST `/delivery-tasks/:code/attempts` | SHIPPER | deliveryresult, amountcollected, deliveryproof?, failurereason?, note?, collectionmethod? → `{ attempt, codTransaction }` |
| createReturn | POST `/returns` | SHOP, DISPATCH, MANAGER | parcelcode, returnreason, returnfacilitycode, returnrecipienttype?, returnaddress?, returnfee?, returnfeepayer? |
| decideReturn | POST `/returns/:code/decide` | MANAGER | decision (`APPROVED`/`REJECTED`) |
| departReturn | POST `/returns/:code/depart` | DISPATCH | — |
| receiveReturn | POST `/returns/:code/receive` | WAREHOUSE | — |
| cancelReturn | POST `/returns/:code/cancel` | SHOP, DISPATCH, MANAGER | reason; trước khi xuất chuyến hoàn |
| createReturnHandover | POST `/returns/:code/handovers` | WAREHOUSE | recipienttype, recipientname?, recipientphone? |
| confirmReturnHandover | POST `/return-handovers/:code/confirm` | WAREHOUSE | handoverstatus, receivedbyname?, receivedbyphone?, handoverproof? |
| createIncident | POST `/incidents` | PICKUP, WAREHOUSE, DISPATCH, SHIPPER, MANAGER | parcelcode, description, incidenttype?, assignedusercode?, blocksflow? |
| updateIncident | PATCH `/incidents/:code` | DISPATCH, WAREHOUSE, MANAGER | incidentstatus, resolution? |
| createCash | POST `/cash-handovers` (idem) | SHIPPER | codtransactioncode, amountsubmitted |
| confirmCash | POST `/cash-handovers/:code/confirm` (idem) | ACCOUNTANT | — |
| createSettlement | POST `/settlements` (idem) | ACCOUNTANT | shopcode, shipmentcodes (mảng hoặc chuỗi "a,b"), settlementperiod? |
| submitSettlement | POST `/settlements/:code/submit` (idem) | ACCOUNTANT | — |
| approveSettlement | POST `/settlements/:code/approve` (idem) | MANAGER | — |
| markSettlementPaid | POST `/settlements/:code/paid` (idem) | ACCOUNTANT | Tạo lệnh chi mô phỏng |
| checkPayout | POST `/settlements/:code/payout-check` (idem) | ACCOUNTANT | Xác minh lệnh đang chờ |
| disputeSettlement | POST `/settlements/:code/dispute` (idem) | SHOP, ACCOUNTANT | reason |
| createUser | POST `/users` | ADMIN | username, fullname, role, password (12–72 byte), phonenumber? |
| resetPassword | PUT `/users/:usercode/password` | ADMIN | password (12–72 byte); thu hồi mọi phiên của tài khoản |
| toggleUser | POST `/users/:usercode/toggle` | ADMIN | — |
| changeRole | PUT `/users/:usercode/role` | ADMIN | role |
| setScope | PUT `/users/:usercode/scope` | ADMIN | field (`shops`/`facilities`/`areas`), values (mảng hoặc chuỗi "a,b") |
| setPermission | PUT `/roles/:role/permissions` | ADMIN | page, allowed |

Mỗi thao tác ghi chạy trong một giao dịch, ghi `tracking_events` khi đổi trạng thái kiện và một dòng `audit_logs`. Báo giá chỉ đọc dữ liệu đầu vào và cấu hình.
