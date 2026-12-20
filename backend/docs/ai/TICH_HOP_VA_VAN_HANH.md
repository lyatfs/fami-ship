> Cấu hình nhóm hiện tại: mỗi tài khoản nhập key riêng trong chatbot. Xem [hướng dẫn chạy local và lưu key riêng](KHOA_RIENG_VA_CHAY_LOCAL.md). Các hướng dẫn GEMINI_API_KEY bên dưới áp dụng cho chế độ AI_KEY_MODE=server.

# Tích hợp AI tạo vận đơn

## Mã nguồn chạy chính

- `backend/`: backend duy nhất đang chạy (Express + PostgreSQL).
- `dist/`: frontend Vite, bao gồm pet Giáng sinh và khung chat.
- `backend/archive/sang-before-integration/`: bản Sáng trước tích hợp, chỉ lưu đối chiếu, không import và không chạy.
- Nền tích hợp: `origin/main` tại `ee4d3f4` và phần AI của Hiếu tại `c6f5df2`; giữ các cập nhật tính phí, workspace, vận hành và thanh toán mô phỏng trên main.
- Bộ xử lý ghép schema/kiểm tra của Sáng với reader, chuẩn hóa và ánh xạ vùng của Hiếu. Không còn quota file trong đường chạy ứng dụng.

## Luồng hoạt động

Đăng nhập backend → tài khoản Shop có quyền vận đơn → pet → `GET /api/ai/status` → nhập mô tả → `POST /api/ai/shipment-draft` → chuẩn hóa bản nháp → người dùng bấm điền → kiểm tra/sửa form → `POST /api/shipments` kèm `Idempotency-Key` → PostgreSQL.

AI chỉ đề xuất bản nháp; không tự tạo vận đơn. Thu gọn không xóa lịch sử; đăng xuất/chuyển tài khoản xóa hội thoại khỏi bộ nhớ và hủy yêu cầu đang chờ. Hội thoại không được ghi vào localStorage.

Form đang mở được giữ lại. Các trường đã sửa (kể cả khi xóa trắng) không bị ghi đè; cặp tỉnh/quận và địa chỉ nhận/giao được bảo vệ cùng nhau. Nếu đổi tỉnh bằng AI nhưng chưa xác định quận, quận cũ được xóa. COD không xác định được phải được người dùng xác nhận, không tự suy ra 0.

Pet chỉ hiện với Shop có quyền tạo vận đơn. `quanly` không được cấp quyền này. Nút nhập tay vẫn hoạt động khi AI tắt/hết hạn mức.

## Chạy tại máy phát triển

Tại gốc repository:

```powershell
npm ci
npm --prefix backend ci
```

Chuẩn bị PostgreSQL theo `backend/README.md`. Nếu chưa có `backend/.env`, sao chép `backend/.env.example` sang `.env`, đặt `DATABASE_URL` và `JWT_SECRET` riêng. Không ghi đè `.env` sẵn có.

Bật Gemini trong `backend/.env`:

```dotenv
AI_SHIPMENT_ENABLED=true
AI_PROVIDER=gemini
GEMINI_API_KEY=<khóa riêng của dự án>
GEMINI_MODEL=gemini-3.5-flash-lite
AI_TIMEOUT_MS=30000
```

Tên model phải là model đang được cấp quyền trong dự án Google. `GEMINI_API_KEY` chỉ nằm ở backend, không đặt vào biến `VITE_*`, không commit. Phiên tích hợp này không ghi lại khóa đã gửi trong hội thoại và không gọi Gemini thật.

Chạy migration cộng thêm (không reset dữ liệu):

```powershell
cd backend
npm run db:migrate
npm start
```

Terminal khác, ở gốc repository:

```powershell
npm run dev
```

Mở `http://127.0.0.1:4173`. Dùng tài khoản Shop đã được tạo/liên kết Shop hoạt động. Với DB mới, tạo admin/danh mục/tài khoản theo hướng dẫn backend. Tài khoản `shop.an / demo123` chỉ tồn tại nếu đã chủ động seed DB demo/test, không phải tài khoản mặc định của hệ thống thật.

Để nghiệm thu không dùng quota Google: đặt `AI_PROVIDER=fake` và bật AI. Nút “Dùng câu mẫu” chỉ điền câu vào ô chat; vẫn phải bấm gửi và nhận phản hồi qua API/backend. Chế độ fake chỉ hiểu các mẫu kiểm thử được định nghĩa trong extractor, không phải AI thật. UI hiển thị rõ chế độ kiểm thử.

## Quota và không mua thêm

Trạng thái chung nằm trong bảng `ai_quota`, được thêm/nâng cấp bởi migration `013_ai_quota.sql`. Không đổi các migration nghiệp vụ 008–012 mới của main; migration 013 cũng xử lý bảng quota từ nhánh Hiếu nếu đã tồn tại.

| Trường hợp | Hành vi |
| --- | --- |
| 429 có dấu hiệu quota ngày | Lưu `AI_QUOTA_EXHAUSTED` và `retryAt` nửa đêm tiếp theo theo `America/Los_Angeles`, có xử lý giờ mùa hè. |
| 429 giới hạn ngắn hạn | Lưu `AI_RATE_LIMITED`; tối thiểu 60 giây hoặc lâu hơn theo `RetryInfo`. |
| 402 / mã hết credit rõ ràng | Lưu `AI_CREDITS_EXHAUSTED`, không tự gán giờ restock khi nhà cung cấp chưa cung cấp lịch. |
| Đang có yêu cầu | `AI_QUOTA_BUSY`; một lease dùng chung cho mọi worker. |
| Không đọc/ghi được kho quota | Từ chối gọi AI; cho nhập tay. |

Google quy định quota theo dự án, không theo API key; RPD làm mới lúc nửa đêm Pacific: https://aistudio.google.com/docs/rate-limits . Toàn bộ worker của một deployment dùng cùng DB và một dự án Google. Cơ chế hiện tại khóa chung Gemini một cách bảo thủ; không đổi key/model để né quota.

Hết thời gian chờ chỉ cho phép người dùng gửi lại, không có vòng lặp tự gọi Gemini. Nếu Google vẫn trả hết quota, backend khóa lại. SDK dùng một attempt, không retry, không tự chọn nhà cung cấp dự phòng.

Credit không có lịch restock xác định vẫn bị khóa. Chỉ quản trị hạ tầng xác minh được việc nhà cung cấp cấp lại hạn mức mới được xóa block trong DB; không có API/nút mở khóa từ client. Không có chức năng mua credit, nâng cấp billing hoặc tự nạp. Để bảo đảm không phát sinh phí phía Google, dự án Google phải giữ Free tier/không bật billing; ứng dụng không thể suy ra trạng thái billing từ một API key.

Lease được nhận/trả bằng câu SQL ngắn; không giữ transaction/kết nối trong khi chờ mạng. HTTP timeout không giải phóng lease khi provider còn chạy; worker bị chết có lease hết hạn sau khoảng chờ lớn hơn timeout provider. Giới hạn lượt theo user/shop dùng bộ nhớ từng instance; khóa provider/quota và single-flight là chung PostgreSQL. Nếu triển khai nhiều replica và cần quota RPM user/shop tuyệt đối, chuyển các bộ đếm đó sang kho dùng chung.

## Hợp đồng API

- `GET /api/ai/status`: yêu cầu đăng nhập; trả `eligible`, `available`, `code`, `retryAt`, `manualEntryAllowed`, và `provider` khi bật.
- `/api/workspace`: vẫn trả dữ liệu nghiệp vụ đầy đủ, thêm `features.aiShipment` và `ai`; không bị router AI thay thế.
- `POST /api/ai/shipment-draft`: chỉ `{ "text": "..." }`, 1–1000 ký tự; chỉ Shop hoạt động có quyền. Không ghi bảng vận đơn/kiện/audit trong bước đọc nháp.
- Bản nháp `DRAFT`: `fields`, `issues`, `districtChoices` khi cần đối chiếu. `SPLIT_REQUIRED`/`UNSUPPORTED` không được tự điền.
- Lỗi: `{ error: { code, message, traceId, retryAt, manualEntryAllowed } }`, thêm header `Retry-After` khi có thời điểm thử lại; không trả payload lỗi thô của SDK hoặc key.
- Xác nhận đơn kiểm tra lại quyền/phạm vi/vùng phục vụ, số nguyên tiền, số đo hợp lệ; idempotency lưu tham chiếu vận đơn, kiểm quyền lại cả khi replay. Cước và tracking vẫn do backend nghiệp vụ tính.

## Kiểm thử

Không dùng DB sản xuất. Test backend và test trình duyệt có reset schema, bắt buộc tên database kết thúc bằng `_test` và phải là DB riêng.

```powershell
# Tại gốc repo
npm test
npm run build
$env:TEST_DATABASE_URL='postgres://.../fami_ship_test'
npm --prefix backend test
npx playwright install chromium
npm run test:ai-ui
```

Có thể đặt `PLAYWRIGHT_CHROMIUM_EXECUTABLE` nếu dùng Chromium đã cài. Không chạy test backend và browser cùng lúc trên cùng DB. Browser test mở backend + Vite tạm, dùng reader giả qua API thật và PostgreSQL thật; không gọi Google.

Kết quả nghiệm thu và phạm vi chưa xác minh được ghi trong `KET_QUA_TICH_HOP.md`.
