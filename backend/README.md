# FAMI Ship Backend

REST API và cơ sở dữ liệu PostgreSQL cho FAMI Ship. Nghiệp vụ chuyển từ `../dist/core.js`; dữ liệu mẫu (Cửa hàng An Nhiên, Nhà sách Mộc, …) chép nguyên văn từ `../dist/data.js` vào `seed/demo-data.js`.

- Node.js + Express 5 + PostgreSQL 16, SQL viết tay (thư mục `migrations/`).
- API chạy ở `http://localhost:3000/api`, xem [docs/api.md](docs/api.md).
- Mọi lệnh bên dưới chạy **trong thư mục `backend/`**.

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
npm install
npm run db:reset                 # tạo bảng và nạp toàn bộ dữ liệu mẫu
npm run dev                      # http://localhost:3000
```

Thử nhanh:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
$login = Invoke-RestMethod http://localhost:3000/api/auth/login -Method Post -ContentType 'application/json' `
  -Body '{"username":"shop.an","password":"demo123"}'
Invoke-RestMethod http://localhost:3000/api/shipments -Headers @{ Authorization = "Bearer $($login.data.token)" }
```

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
npm run db:reset
npm run dev                          # http://localhost:3000
```

```bash
TOKEN=$(curl -s localhost:3000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"username":"shop.an","password":"demo123"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.token')
curl -s localhost:3000/api/shipments -H "Authorization: Bearer $TOKEN"
```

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
| `npm run db:reset` | Xoá sạch dữ liệu, tạo lại bảng, nạp dữ liệu mẫu |
| `npm run db:migrate` | Chỉ chạy migration mới |
| `npm test` | Chạy 100 test trên DB `fami_ship_test` (không đụng dữ liệu chính) |

## Biến môi trường (`.env`)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://fami:fami@localhost:5433/fami_ship` | DB chính |
| `TEST_DATABASE_URL` | `postgres://fami:fami@localhost:5433/fami_ship_test` | DB cho `npm test` |
| `JWT_SECRET` | `change-me` | Khoá ký token, **đổi khi triển khai thật** |
| `JWT_TTL` | `8h` | Thời hạn đăng nhập |
| `PORT` | `3000` | Cổng API |

## Tài khoản demo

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
| `Error: listen EADDRINUSE :::3000` | Cổng 3000 đang bận, đổi `PORT` trong `.env` |
| `npm test` báo không tìm thấy file test | Cần Node.js 22 trở lên (`node -v`) |
| PowerShell: `npm.ps1 cannot be loaded because running scripts is disabled` | Chạy một lần `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, hoặc gõ `npm.cmd` thay cho `npm` |
| Windows: `docker: command not found` / `error during connect` | Docker Desktop chưa mở hoặc chưa sẵn sàng; mở lại và đợi biểu tượng cá voi chuyển xanh |

## Lưu ý

- **Chưa bật CORS.** Nếu giao diện chạy ở cổng khác (vd. `http://localhost:4173`) và gọi thẳng `http://localhost:3000/api`, trình duyệt sẽ chặn. Khi nối frontend cần một trong hai cách: thêm middleware CORS (gói `cors`) cho origin của frontend, hoặc cho frontend gọi qua proxy cùng origin (vd. `server.proxy` của Vite trỏ `/api` về `http://localhost:3000`).
- **Đổi `JWT_SECRET`** khi chạy ở môi trường thật; giá trị mặc định `change-me` chỉ dùng để demo.
- **PostgreSQL không tự chạy khi khởi động máy.** Mỗi lần dùng phải bật Docker (Windows: mở Docker Desktop; Linux: `sudo systemctl start docker`) rồi `docker compose up -d db`, hoặc bật service PostgreSQL ở cách B, trước khi `npm run dev`. Container không đặt `restart`, nên tắt Docker là PostgreSQL tắt theo.
- **Lỗi 409 "Dữ liệu đang được cập nhật, vui lòng thử lại."** là xung đột khi hai người cùng sửa một dữ liệu; frontend nên cho thử lại.
- **Dashboard và báo cáo** đọc toàn bộ dữ liệu mỗi lần gọi: ổn với dữ liệu demo, cần tối ưu nếu lên vài nghìn kiện. Các chỗ khác với giao diện demo xem [docs/deviations.md](docs/deviations.md).

## Tài liệu

- [docs/api.md](docs/api.md): toàn bộ endpoint và ánh xạ từ các thao tác `perform()` của giao diện.
- [docs/deviations.md](docs/deviations.md): chỗ backend khác `core.js` hoặc tài liệu thiết kế, và giới hạn đã biết.
- [docs/superpowers/](docs/superpowers/): thiết kế và kế hoạch triển khai.

## Cấu trúc

```
migrations/   schema SQL (001–007)
seed/         dữ liệu mẫu (demo-data.js chép từ ../dist/data.js) và danh mục trạng thái
scripts/      migrate.js, reset.js
src/lib/      sinh mã, phạm vi dữ liệu, trạng thái, lỗi, phân trang
src/modules/  auth, catalog, admin, shipments, pickups, warehouse, trips, deliveries, returns, incidents, finance, reports
test/         node:test + supertest
```
