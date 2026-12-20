# FAMI Ship Backend

## AI với khóa Gemini riêng cho từng người

Mặc định hệ thống giữ chế độ khóa máy chủ. Để cho phép mỗi tài khoản Shop lưu khóa Gemini riêng, chạy `npm run ai:setup` trong `backend/`, cập nhật cơ sở dữ liệu theo [hướng dẫn](docs/ai/KHOA_RIENG_VA_CHAY_LOCAL.md) rồi khởi động lại backend.

REST API và cơ sở dữ liệu PostgreSQL cho FAMI Ship. Giao diện Vite đọc dữ liệu theo phạm vi tài khoản và ghi nghiệp vụ qua API. Dữ liệu mẫu trong `seed/demo-data.js` chỉ dùng khi chủ động reset cơ sở dữ liệu kiểm thử.

- Node.js + Express 5 + PostgreSQL 16, SQL viết tay (thư mục `migrations/`).
- API chạy ở `http://localhost:3300/api`, xem [docs/api.md](docs/api.md).
- Mọi lệnh bên dưới chạy **trong thư mục `backend/`**.

## Trợ lý tạo vận đơn

Chạy `npm ci` và `npm run db:migrate` để cài bộ đọc và thêm bảng hạn mức ở migration 013. Trợ lý mặc định tắt. Xem [cách bật chế độ mô phỏng và các câu nhập mẫu](docs/api.md#trợ-lý-điền-vận-đơn). Khi chạy `npm test`, dùng database riêng có tên kết thúc bằng `_test` vì bộ kiểm thử tạo lại schema. Kiểm thử dùng dữ liệu giả, không cần khóa Gemini.

## Cần cài

| | Windows | Linux |
| --- | --- | --- |
| Node.js **22 trở lên** | [nodejs.org](https://nodejs.org) bản LTS, hoặc `winget install OpenJS.NodeJS.LTS` | `pacman -S nodejs npm` / `apt install nodejs npm` (hoặc nvm) |
| PostgreSQL 16 | **Cách A:** Docker Desktop · **Cách B:** bộ cài PostgreSQL | **Cách A:** Docker · **Cách B:** gói `postgresql` |

Chỉ cần **một** trong hai cách A hoặc B.

---

## Windows (PowerShell)

### 1. Chuẩn bị PostgreSQL

**Cách A: Docker Desktop**

1. Cài [Docker Desktop](https://www.docker.com/products/docker-desktop/) (bộ cài tự bật WSL 2 nếu máy chưa có, có thể phải khởi động lại máy) rồi mở nó lên. Biểu tượng cá voi chuyển xanh là sẵn sàng.
2. Trong thư mục `backend`:

   ```powershell
   docker compose up -d db
   ```

   PostgreSQL chạy ở cổng **5433**, tự tạo hai DB `fami_ship` và `fami_ship_test`, tài khoản `fami` / `fami`. Giữ nguyên `.env` mặc định.

**Cách B: Cài PostgreSQL trực tiếp**

1. Tải bộ cài PostgreSQL 16 tại [postgresql.org/download/windows](https://www.postgresql.org/download/windows/). Ghi nhớ mật khẩu user `postgres`, cổng mặc định **5432**.
2. Mở **SQL Shell (psql)** từ menu Start (hoặc pgAdmin → Query Tool), đăng nhập bằng `postgres`, chạy:

   ```sql
   CREATE USER fami WITH PASSWORD 'fami';
   CREATE DATABASE fami_ship OWNER fami;
   CREATE DATABASE fami_ship_test OWNER fami;
   ```

3. Ở bước 2 bên dưới, sửa cổng trong `.env` từ `5433` thành `5432`.

### 2. Cài và chạy

```powershell
Copy-Item .env.example .env      # Cách B: mở .env, đổi 5433 -> 5432
# Đổi JWT_SECRET trong .env thành chuỗi ngẫu nhiên trước khi chạy API.
npm install
npm run db:bootstrap             # tạo bảng và duy nhất tài khoản admin
npm run dev                      # http://localhost:3300
```

Thử nhanh:

```powershell
Invoke-RestMethod http://localhost:3300/api/health
```

Mở `http://127.0.0.1:4173` sau khi chạy Vite ở thư mục gốc. Đăng nhập bằng `admin` và mật khẩu ngẫu nhiên mà `db:bootstrap` in ra.

### 3. Tắt

- Dừng API: `Ctrl + C` trong cửa sổ đang chạy `npm run dev`.
- Cách A: `docker compose stop` (dữ liệu vẫn giữ trong volume; `docker compose down -v` mới xoá hẳn). Muốn tắt hẳn Docker thì thoát Docker Desktop (chuột phải biểu tượng cá voi → Quit). Để Docker Desktop không tự mở khi bật máy: Settings → General → bỏ chọn *Start Docker Desktop when you sign in*.
- Cách B: PostgreSQL chạy dạng Windows service; muốn tắt thì vào **Services** → `postgresql-x64-16` → Stop.

---

## Linux

### 1. Chuẩn bị PostgreSQL

**Cách A: Docker**

```bash
sudo systemctl start docker          # Docker không tự chạy khi khởi động máy, bật tay mỗi lần dùng
sudo docker compose up -d db         # cổng 5433, tự tạo fami_ship và fami_ship_test
```

Bỏ `sudo` ở lệnh `docker compose` nếu tài khoản đã thuộc nhóm `docker`.

Máy dùng để phát triển đặt Docker ở chế độ không tự chạy khi khởi động (`docker.service`, `docker.socket`, `containerd.service` đều disabled). Muốn đặt giống vậy trên máy khác:

```bash
sudo systemctl disable --now docker.socket docker.service containerd.service
```

**Cách B: Cài trực tiếp**

```bash
sudo pacman -S postgresql            # Debian/Ubuntu: sudo apt install postgresql
sudo -u postgres initdb -D /var/lib/postgres/data   # chỉ Arch, lần đầu
sudo systemctl start postgresql
sudo -u postgres psql -c "CREATE USER fami WITH PASSWORD 'fami';" \
  -c "CREATE DATABASE fami_ship OWNER fami;" -c "CREATE DATABASE fami_ship_test OWNER fami;"
```

Sau đó đổi cổng trong `.env` thành `5432`.

### 2. Cài và chạy

```bash
cp .env.example .env
npm install
npm run db:bootstrap
npm run dev                          # http://localhost:3300
```

Mở `http://127.0.0.1:4173` sau khi chạy Vite ở thư mục gốc. Đăng nhập bằng `admin` và mật khẩu ngẫu nhiên mà `db:bootstrap` in ra.

### 3. Tắt

```bash
sudo docker compose stop             # Cách A: dừng PostgreSQL, dữ liệu vẫn giữ
sudo systemctl stop docker.socket docker.service containerd.service   # tắt hẳn Docker
sudo systemctl stop postgresql       # Cách B
```

---

## Lệnh thường dùng

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Chạy API, tự khởi động lại khi sửa code |
| `npm start` | Chạy API (không theo dõi file) |
| `npm run db:bootstrap` | Tạo schema và đúng một quản trị viên trên DB chưa có người dùng; không xoá dữ liệu |
| `npm run db:reset` | Xoá sạch dữ liệu rồi nạp 11 tài khoản và nghiệp vụ mẫu; chỉ chạy trên DB test, hoặc cần `ALLOW_DEMO_RESET=yes` khi chủ động reset DB khác |
| `npm run db:migrate` | Chỉ chạy migration mới |
| `npm test` | Tạo lại schema và kiểm thử trên DB riêng có tên kết thúc bằng `_test`. Không trỏ vào DB cần giữ dữ liệu |

## Biến môi trường (`.env`)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://fami:fami@localhost:5433/fami_ship` | DB chính |
| `TEST_DATABASE_URL` | `postgres://fami:fami@localhost:5433/fami_ship_test` | DB cho `npm test` |
| `JWT_SECRET` | `change-me` | Khoá ký token, **đổi khi triển khai thật** |
| `JWT_TTL` | `8h` | Thời hạn đăng nhập |
| `PORT` | `3300` | Cổng API |
| `HOST` | `127.0.0.1` | Địa chỉ API lắng nghe trong máy |

## Tài khoản

`db:bootstrap` tạo một tài khoản `admin` với mật khẩu ngẫu nhiên in ra một lần; chỉ bản băm được lưu trong PostgreSQL. Cơ sở dữ liệu khởi đầu không có Shop, kho, tuyến, xe, vận đơn hoặc tài khoản nghiệp vụ. Quản trị viên tạo danh mục ở **Phạm vi dữ liệu**, tạo tài khoản ở **Tài khoản**, rồi gán mã Shop/kho/vùng cho từng người. Mỗi người có thể đổi mật khẩu qua nút ở thanh trên cùng. Chạy lại `db:bootstrap` trên DB đã có tài khoản sẽ từ chối, không ghi đè dữ liệu.

Danh sách dưới đây chỉ xuất hiện khi chủ động chạy `db:reset` để nạp dữ liệu kiểm thử.

Mật khẩu chung: `demo123`.

| Tên đăng nhập | Vai trò | Phạm vi |
| --- | --- | --- |
| `shop.an` | Shop | Cửa hàng An Nhiên (SHOP001) |
| `shop.moc` | Shop | Nhà sách Mộc (SHOP002) |
| `layhang` | Nhân viên lấy hàng | Kho HN01, khu vực HN |
| `kho.hn` | Nhân viên kho | Kho HN01 |
| `kho.hcm` | Nhân viên kho | Kho HCM01 |
| `dieuphoi` | Điều phối | Cả 4 kho và 4 khu vực |
| `shipper.hcm` | Shipper | Kho HCM01, khu vực HCM |
| `shipper.hn` | Shipper | Kho HN01, khu vực HN |
| `ketoan` | Kế toán | Theo vai trò |
| `quanly` | Quản lý | Cả 4 kho |
| `quantri` | Quản trị viên | Tài khoản, quyền, phạm vi |

## Lỗi hay gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| `ECONNREFUSED 127.0.0.1:5433` | PostgreSQL chưa chạy (mở Docker Desktop / `docker compose up -d db`), hoặc đang dùng cách B mà chưa đổi cổng thành `5432` |
| `password authentication failed for user "fami"` | Chưa tạo user `fami` (cách B, bước tạo DB) hoặc sai mật khẩu trong `.env` |
| `database "fami_ship_test" does not exist` khi `npm test` | Tạo thêm DB test như hướng dẫn cách B; với Docker, xoá volume cũ rồi chạy lại: `docker compose down -v` → `docker compose up -d db` |
| `Error: listen EADDRINUSE :::3300` | Cổng 3300 đang bận, đổi `PORT` trong `.env` và địa chỉ proxy trong `vite.config.js` |
| `npm test` báo không tìm thấy file test | Cần Node.js 22 trở lên (`node -v`) |
| PowerShell: `npm.ps1 cannot be loaded because running scripts is disabled` | Chạy một lần `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, hoặc gõ `npm.cmd` thay cho `npm` |
| Windows: `docker: command not found` / `error during connect` | Docker Desktop chưa mở hoặc chưa sẵn sàng; mở lại và đợi biểu tượng cá voi chuyển xanh |

## Lưu ý

- **Vite đã proxy `/api/`** sang backend cổng 3300. Khi triển khai bản build, web server cần chuyển `/api/` về backend theo cách tương tự.
- **Đổi `JWT_SECRET`** khi chạy ở môi trường thật; giá trị mặc định `change-me` chỉ dùng để demo.
- **PostgreSQL không tự chạy khi khởi động máy.** Mỗi lần dùng phải bật Docker (Windows: mở Docker Desktop; Linux: `sudo systemctl start docker`) rồi `docker compose up -d db`, hoặc bật service PostgreSQL ở cách B, trước khi `npm run dev`. Container không đặt `restart`, nên tắt Docker là PostgreSQL tắt theo.
- **Lỗi 409 "Dữ liệu đang được cập nhật, vui lòng thử lại."** là xung đột khi hai người cùng sửa một dữ liệu; frontend nên cho thử lại.
- **Nâng cấp từ 011** bằng `npm run db:migrate`. Xem [cước, SLA, KPI, phân trang và chuyển khoản mô phỏng](docs/operations.md).

## Tài liệu

- [docs/api.md](docs/api.md): toàn bộ endpoint và ánh xạ từ các thao tác `perform()` của giao diện.
- [docs/deviations.md](docs/deviations.md): chỗ backend khác `core.js` hoặc tài liệu thiết kế, và giới hạn đã biết.
- [docs/superpowers/](docs/superpowers/): thiết kế và kế hoạch triển khai.

## Cấu trúc

```
migrations/   schema SQL (001–015)
seed/         dữ liệu mẫu (demo-data.js chép từ ../dist/data.js) và danh mục trạng thái
scripts/      migrate.js, bootstrap-admin.js, reset.js, clear-bootstrap-catalog.js
src/lib/      sinh mã, phạm vi dữ liệu, trạng thái, lỗi, phân trang
src/modules/  auth, catalog, admin, shipments, pickups, warehouse, trips, deliveries, returns, incidents, finance, reports
test/         node:test + supertest
```
