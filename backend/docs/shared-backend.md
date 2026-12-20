# Backend dùng chung cho nhóm

Trạng thái: đã chuẩn bị image và cấu hình frontend; CHƯA triển khai vì chưa có server/tài khoản hosting đích. Không có URL dùng chung được xác nhận.

## Phía server

Cần server chạy Node/container, PostgreSQL bền vững và HTTPS. Build context là backend/ với Dockerfile trong thư mục này. Image chỉ chứa mã runtime, migration và bootstrap; không chứa .env, model TFVN, archive hay dữ liệu local.

Biến môi trường trên server:

- HOST=0.0.0.0; PORT theo nhà cung cấp (mặc định 3300).
- NODE_ENV=production.
- DATABASE_URL: kết nối database của server, không dùng localhost:5433 trên máy phát triển.
- JWT_SECRET: chuỗi bí mật riêng cho server, không dùng change-me.
- AI_SHIPMENT_ENABLED=true; AI_PROVIDER=gemini.
- GEMINI_API_KEY: nhập trong secret/environment của server.
- GEMINI_MODEL=gemini-3.5-flash-lite.
- AI_TIMEOUT_MS=30000; AI_USER_RPM=10; AI_SHOP_RPM=30.

Sau khi có database, chạy `node scripts/migrate.js` một lần trước bản deploy mới. Database mới dùng `node scripts/bootstrap-admin.js` với ADMIN_USERNAME/ADMIN_PASSWORD trong môi trường lệnh khởi tạo. Không reset/seed demo vào database đang có dữ liệu. Tạo shop đang hoạt động, tài khoản SHOP liên kết shop, quyền và vùng giao hàng qua quản trị; tài khoản demo local không tự xuất hiện trên server.

Database dùng chung lưu cả tài khoản, vận đơn và quota. Các thành viên phải đăng nhập tài khoản trên server, không dùng token của backend local. Không chỉ đổi riêng URL gọi Gemini vì auth và quota đang phụ thuộc database của backend này.

Bật HTTPS qua nền tảng hosting/reverse proxy. Không công khai PostgreSQL. Chưa tự tạo dịch vụ tính phí hoặc chuyển dữ liệu local.

## Phía thành viên nhóm

Sau khi có URL thật, tạo `.env.local` tại gốc repo:

```dotenv
FAMI_API_TARGET=https://YOUR-BACKEND-HOST
```

Chạy `npm ci`, `npm run dev` rồi đăng nhập bằng tài khoản đã cấp trên server. Không cần key Gemini hay PostgreSQL cục bộ. Proxy `/api/` chuyển toàn bộ API tới cùng backend, giữ `/api.js` là module frontend. Biến này chỉ dùng cho Vite dev/preview, không đưa key vào bundle. Khi đổi URL phải khởi động lại Vite.

Nếu triển khai frontend tĩnh, hosting phải cấu hình reverse proxy `/api/` đến backend; cấu hình Vite không tự tạo proxy trên hosting tĩnh.

## Kiểm tra sau triển khai

1. GET /api/health trả database OK.
2. Đăng nhập SHOP trên database server.
3. GET /api/ai/status báo available.
4. POST /api/ai/shipment-draft với câu thử; xác nhận trường người nhận, COD và cảnh báo.
5. Kiểm tra từ frontend trên máy thứ hai, quota khóa dùng chung và key không xuất hiện trong trình duyệt.

Chỉ khi các bước trên đạt mới công bố URL cho nhóm. Chưa thực hiện chúng trên server ở thời điểm viết tài liệu này.

## Triển khai miễn phí: Render Free + Neon Free

Trạng thái: CHƯA tạo server/database; chưa có URL public. Hai dịch vụ chưa được kết nối. Không có tài nguyên trả phí được tạo.

`backend/render.yaml` chỉ tạo một web service `plan: free`. Không tạo database Render. Không dùng preDeployCommand vì gói Free không hỗ trợ; container chạy migration trước khi mở API. Chỉ dùng một instance và tắt auto deploy. Không đồng thời chạy migration thủ công trong lúc container khởi động.

1. Kết nối tài khoản Render và Neon, chọn gói Free ở cả hai. Không thêm thẻ thanh toán, không mua credit, không bật auto top-up.
2. Tạo một project Neon Free, vùng gần Render Singapore nếu có. Dùng connection string trực tiếp (không có `-pooler` trong hostname), giữ tham số TLS do Neon cung cấp. Lưu riêng làm DATABASE_URL trên Render; không dán vào chat/repo.
3. Cấp Render quyền đọc repo GitHub riêng tư `lyatfs/fami-ship`. Chọn branch `sangggg`, Blueprint path `backend/render.yaml`. Trước khi áp dụng xác nhận dịch vụ vẫn Free và không có resource trả phí.
4. Đặt GEMINI_API_KEY qua secret trên Render, dùng khóa đã xác nhận hoạt động trong backend/.env local. JWT_SECRET được Render sinh. Không đưa khóa vào frontend hoặc Git.
5. Sau khi schema migrate xong, dùng kết nối Neon trong môi trường tiến trình riêng để chạy `node scripts/bootstrap-admin.js` từ máy quản trị với ADMIN_USERNAME và ADMIN_PASSWORD được cấp riêng. Không đổi DATABASE_URL của backend local đang chạy. Không dùng tài khoản/mật khẩu demo công khai trên server.
6. Qua quản trị tạo tài khoản nhóm, shop đang hoạt động, quyền và vùng giao hàng. Database mới không tự có dữ liệu local; không chạy reset/seed demo.
7. Kiểm tra health, đăng nhập SHOP, AI status và một yêu cầu draft thật. Sau khi đạt mới đưa URL Render thực tế vào cấu hình frontend mặc định của repo.

Render Free có thể ngủ sau 15 phút không có truy cập; lần đầu khi thức dậy có thể chậm khoảng một phút. Không dùng ping để giữ thức. Không có shell/pre-deploy job trên gói Free. Hết hạn mức dịch vụ thì chờ hoặc tạm ngưng, không nâng cấp trả phí. Quota Gemini vẫn khóa chung trong database.

Tài liệu: https://render.com/docs/free ; https://neon.com/docs/connect/connect-from-any-app

## Kiểm tra đã thực hiện

Build frontend và cấu hình proxy local/remote đã đạt. Máy hiện tại chưa có Docker nên chưa chạy thử image. Chưa thể xác minh kết nối TLS Neon, migration, tài khoản hay Gemini trên server cho đến khi có kết nối hai tài khoản.
