# Chạy FAMI Ship với API key Gemini riêng

Mỗi thành viên chạy frontend, backend và PostgreSQL trên máy mình. Khi mở pet Chopper bằng tài khoản SHOP, nhập API key một lần; backend lưu mã hóa trong PostgreSQL theo tài khoản đang đăng nhập. Không có tài khoản Google hay khóa dùng chung trong repo.

## 1. Chuẩn bị

- Node.js 24 LTS (backend hỗ trợ từ 22), Git.
- PostgreSQL 16 hoặc Docker Desktop. Nếu cài trực tiếp PostgreSQL, xem backend/README.md để tạo database và điều chỉnh cổng.
- API key Gemini của chính bạn, lấy từ Google AI Studio. Để tránh chi phí Gemini, dùng project Free tier không bật billing; ứng dụng không thể bảo đảm miễn phí nếu bạn cung cấp khóa thuộc project trả phí.

## 2. Tải đúng branch

```powershell
git clone --branch sangggg https://github.com/lyatfs/fami-ship.git
cd fami-ship
npm ci
cd backend
npm ci
```

Repo riêng tư cần được chủ repo cấp quyền GitHub.

## 3. Cấu hình backend

Chạy trong backend/:

```powershell
npm run ai:setup
docker compose up -d db
```

`ai:setup` tạo .env từ mẫu nếu chưa có, sinh JWT_SECRET nếu còn mặc định, sinh AI_KEY_ENCRYPTION_KEY và bật AI_KEY_MODE=user. Nếu .env đã tồn tại, lệnh giữ cấu hình database và các khóa bí mật đã có. Không cần nhập Gemini key vào file .env.

Với Docker mặc định, database là fami_ship tại localhost:5433. Nếu bạn dùng PostgreSQL khác, chỉnh DATABASE_URL trong backend/.env trước bước tiếp theo. Không đưa .env lên Git. Giữ file này cùng bản sao lưu database: mất hoặc thay AI_KEY_ENCRYPTION_KEY sẽ không đọc được các API key đã lưu; khi đó người dùng phải nhập lại khóa. Không tự sinh lại khóa mã hóa mỗi lần chạy server.

**Database mới, chưa có người dùng:**

```powershell
npm run db:bootstrap
```

Lệnh tạo bảng và tài khoản admin, in mật khẩu khởi tạo một lần. Lưu mật khẩu ở nơi riêng.

**Database đã có dữ liệu:**

```powershell
npm run db:migrate
```

Migration 015 chỉ thêm bảng khóa cá nhân, không xóa tài khoản/vận đơn. Không chạy db:reset để cập nhật. Không bootstrap lại database đã có người dùng.

## 4. Chạy hai cửa sổ terminal

Cửa sổ 1, trong backend/:

```powershell
npm start
```

Cửa sổ 2, tại gốc repo:

```powershell
npm run dev
```

Mở http://127.0.0.1:4173. Vite chuyển yêu cầu API tới backend local tại http://127.0.0.1:3300.

Với database mới: đăng nhập admin, tạo Shop đang hoạt động, danh mục vùng lấy/giao hàng, rồi tạo tài khoản vai trò SHOP và liên kết đúng Shop/quyền tạo đơn. Admin/Quản lý không hiện pet tạo đơn dành cho SHOP. Với database demo đã có, giữ các tài khoản hiện tại.

## 5. Nhập và dùng key trên chatbot

1. Đăng nhập SHOP, nhấn pet Chopper.
2. Nếu chưa có khóa, chatbot hiện ô **API key Gemini của bạn**. Dán khóa, bấm **Lưu khóa**.
3. Giao diện xóa nội dung ô nhập sau khi gửi. Backend lưu khóa mã hóa; trạng thái chỉ trả 4 ký tự cuối, không trả khóa đầy đủ.
4. Nhập mô tả vận đơn, gửi cho Gemini; kiểm tra bản nháp rồi bấm **Điền vào biểu mẫu**. Lưu khóa không gọi Gemini để kiểm tra; yêu cầu tạo bản nháp đầu tiên mới xác nhận khóa có quyền dùng model.
5. Đóng/mở chatbot, tải lại trang hoặc khởi động lại backend vẫn dùng khóa đã lưu. Đăng xuất không xóa khóa.
6. Nhấn **Khóa Gemini** để thay khóa hoặc **Xóa khóa đã lưu**. Xóa tại đây không thu hồi khóa trên Google AI Studio.

Khóa không lưu trong localStorage/sessionStorage. Các tài khoản khác nhau có khóa riêng kể cả khi liên kết cùng Shop. Nếu nhiều tài khoản nhập cùng khóa, chúng dùng chung trạng thái quota trong database. Các khóa khác nhau cùng project Google vẫn chia sẻ quota thực tế của Google; backend chưa có mã project để gom chúng trước khi nhà cung cấp trả lỗi.

Không có tự mua token, nạp tiền, đổi model/key dự phòng hoặc tự nâng gói. Khi Google báo hết quota, ứng dụng khóa theo loại giới hạn và chỉ mở lại theo thời điểm phù hợp. Xóa rồi lưu lại cùng khóa không xóa trạng thái quota. Ngừng dùng AI vẫn có thể nhập tay.

## 6. Khi gặp lỗi

- Không kết nối backend: kiểm tra API 3300 và PostgreSQL đang chạy.
- Kho khóa chưa sẵn sàng: chạy ai:setup, db:migrate và khởi động lại backend; không ghi đè khóa mã hóa cũ.
- Gemini từ chối: kiểm tra key còn hiệu lực, quyền API, project và model GEMINI_MODEL; thay key trong chatbot nếu cần. Model mặc định gemini-3.5-flash-lite phải được project cho phép.
- Không hiện nhập key: kiểm tra AI_SHIPMENT_ENABLED=true, AI_PROVIDER=gemini, AI_KEY_MODE=user rồi restart.
- Chưa có mã vùng: quản trị bổ sung danh mục vùng phục vụ; key Gemini không tự tạo dữ liệu địa chỉ.

Chỉ chế độ tương thích AI_KEY_MODE=server mới dùng GEMINI_API_KEY từ .env. Chế độ user mặc định không dùng khóa server dự phòng khi người dùng chưa nhập hoặc khóa riêng bị lỗi.

## 7. Kiểm thử

```powershell
# Backend: chỉ dùng database TEST_DATABASE_URL có tên kết thúc bằng _test
npm test
```

Tại gốc repo: `npm test`, `npm run build`. Test trình duyệt: `node tests/browser/ai-keys.mjs` và `node tests/browser/ai-reapply.mjs` cần frontend/backend demo local đang chạy; mock Gemini để không tiêu quota. Có thể đặt PLAYWRIGHT_CHROMIUM_EXECUTABLE tới Chrome cục bộ hoặc cài Chromium bằng Playwright.

Dừng ứng dụng bằng Ctrl+C trong từng terminal. `docker compose stop` dừng database và giữ dữ liệu; không dùng down -v nếu muốn giữ tài khoản và khóa đã lưu.

## Kết quả xác minh bản cập nhật

- Backend: 276/276 kiểm thử đạt; frontend: 74/74 đạt; build thành công.
- Trình duyệt: nhập/lưu/tải lại/xóa key, đổi tài khoản, không lưu key trong browser storage; tái sử dụng nút điền biểu mẫu đều đạt.
- Gemini thật: dùng key đã lưu theo tài khoản tạo bản nháp thành công, COD 1.200.000 đồng. Không lưu vận đơn khi kiểm tra.

## Khởi động nhanh trên Windows

Sau khi cài dependencies, cấu hình `.env` và khởi tạo/migrate database lần đầu, nhấp đúp `start-fami.cmd` ở thư mục gốc repo. File tự bật PostgreSQL, backend và Vite, kiểm tra kết nối rồi mở trang đăng nhập. Không cần build khi chạy bằng Vite.

Launcher dùng lại database tại `backend/.runtime/postgres` nếu có; nếu không, dùng PostgreSQL đã chạy hoặc Docker Compose (cần mở Docker Desktop trước). Không reset/seed dữ liệu. Nếu báo cổng 4173 đang bị chiếm bởi Python, dừng tiến trình Python cũ rồi chạy lại. Các tiến trình chạy nền; đóng tab không dừng dịch vụ. Log nằm trong `backend/.runtime/`.
