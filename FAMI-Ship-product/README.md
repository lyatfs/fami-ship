# FAMI Ship — bản mẫu giao diện sản phẩm

Bàn giao phần Sáng cho Hiếu/Hùng: [code, hợp đồng sự kiện, kết quả test và phần còn thiếu](handoff/BAN_GIAO_SANG_CHO_HIEU_HUNG.md).

Bản web một trang dựng theo tài liệu `NELMS_Dac_ta_he_thong_va_huong_dan_xay_dung_UI.md`. Có các vai trò Shop, Nhân viên lấy hàng, Nhân viên kho, Điều phối, Shipper, Kế toán, Quản lý, Quản trị và trang tra cứu công khai.

## Chạy tại máy

```powershell
python -m http.server 4173 --directory dist
```

Mở `http://localhost:4173`. Chọn tài khoản mẫu trên màn hình đăng nhập; mật khẩu chung `demo123`. Dữ liệu thao tác được lưu trong `localStorage` của trình duyệt.

Kiểm tra logic nghiệp vụ:

```powershell
node tests.mjs
node dashboard-tests.mjs
```

## Phạm vi bản mẫu

### Module giao hàng của Sáng (đang tích hợp)

Logic giao hàng và COD mới nằm trong `dist/sang-delivery.js`; yêu cầu hoàn, sự cố và mốc kết quả từ kho/vận tải nằm trong `dist/sang-returns-incidents.js`. `dist/sang-status.js` kiểm tra các chuyển trạng thái kiện của luồng này. `dist/core.js` chuyển các hành động liên quan sang hai module trước khi xử lý phần nghiệp vụ cũ.

Phân công giao chỉ tạo nhiệm vụ `ASSIGNED`; kiện chuyển `OUT_FOR_DELIVERY` sau xác nhận bàn giao thực tế của kho trong bản demo. Giao thất bại lưu riêng từng lần giao và số thực thu. Khi mọi kiện đã giao và COD khớp, module ghi một sự kiện `DELIVERY_COMPLETED` vào `sangOutbox` trong trạng thái trình duyệt; đây là outbox mô phỏng, chưa có dispatcher/backend gửi sang module Hùng. Các xác nhận kho và hoàn trong giao diện hiện là adapter mô phỏng của phần Hiếu. Harness `node tests/run.mjs --browser` đã đạt 32 mục logic/hồi quy và 17 ca Chrome; xem `tests/README.md` để biết ca kiểm thử, các lỗi đã sửa và giới hạn kiểm chứng.

Dữ liệu seed mới có ít nhất 20 nhiệm vụ giao. Nếu cần seed mới, lưu lại dữ liệu demo đang thao tác trước khi xóa khóa `nelms-demo-v2` trong `localStorage` rồi tải lại trang. Các kỳ vọng trong `dashboard-tests.mjs` đã được cập nhật theo seed mới; kiểm tra tài chính được giữ lại.

Giao diện có các phân hệ hợp nhất từ 34 màn hình đặc tả: tổng quan, vận đơn, lấy hàng, tiếp nhận kho, tồn kho, chuyến, giao hàng, hoàn hàng, sự cố, COD, nộp tiền, đối soát, báo cáo, tài khoản, phân quyền và phạm vi dữ liệu. Có lọc, tìm kiếm, phân trang, chi tiết, lịch sử trạng thái và thao tác chuyển trạng thái theo vai trò.

Đây là bản mẫu tương tác để duyệt sản phẩm. Đăng nhập, phân quyền và dữ liệu chỉ chạy trong trình duyệt; chưa có Backend, cơ sở dữ liệu, API, xác thực thật, tải tệp bằng chứng hoặc thanh toán thật. Luồng vận chuyển hoàn được mô phỏng qua các bước duyệt, xuất, nhận, bàn giao; chưa gắn chuyến vận tải chiều về. Công thức phí, danh mục dịch vụ, ma trận quyền chi tiết, giới hạn lần giao, xử lý COD thiếu và công thức báo cáo cần được nhóm nghiệp vụ chốt trước khi xây hệ thống vận hành.


## Giao diện FAMI Ship

Nhận diện FAMI Ship áp dụng cho trang đăng nhập, menu, tiêu đề trình duyệt, favicon, tra cứu công khai và tên file CSV. Khóa dữ liệu cũ được giữ để không mất dữ liệu mẫu đã thao tác.

Menu phân nhóm Đơn hàng, Kho & vận tải, Giao hàng, Tài chính và Cấu hình. Các danh sách có tab trạng thái, từ khóa, khoảng ngày, lưu bộ lọc riêng theo tài khoản, chọn nhiều dòng, ẩn/hiện cột và xuất CSV theo dữ liệu đang lọc hoặc đang chọn.

Tham khảo cấu trúc tương tác từ tài liệu chính thức Sapo:
- https://help.sapo.vn/quan-ly-danh-sach-van-don
- https://help.sapo.vn/xem-danh-sach-don-va-thao-tac-nhanh-hang-loat-don-hang

Giao diện sử dụng nhận diện riêng của FAMI Ship. Các quy tắc và vai trò logistics tiếp tục theo đặc tả gốc.

## Dashboard Trung tâm vận hành

Nhấn **Trung tâm vận hành** hoặc **Dashboard** trên menu để mở `#overview`. Dashboard thay thế tổng quan đơn giản trước đây, giữ đường dẫn cũ và dữ liệu đã lưu.

- Lọc đồng thời ngày tạo vận đơn, Shop, kho hiện tại và trạng thái tổng hợp. Ngày báo cáo dùng giờ Việt Nam. Bộ lọc được giới hạn theo phạm vi tài khoản; Đặt lại xóa toàn bộ điều kiện.
- Số vận đơn, số đơn giao đủ tất cả kiện, tồn kho và kiện giao thất bại được đếm từ trạng thái hiện tại. Không sử dụng tỷ lệ thành công hoặc KPI chưa được nhóm nghiệp vụ xác nhận.
- Biểu đồ số đơn theo ngày (theo tháng nếu kỳ dài hơn 31 ngày), kèm bảng số liệu. Bấm cột, thanh trạng thái hoặc kho để lọc dashboard.
- Hàng chờ gồm các hồ sơ sự cố, hoàn, lấy/giao, sai lệch nhận kho, nộp COD và đối soát mà tài khoản được phép mở. Có mở chi tiết và mở rộng toàn bộ danh sách.
- COD chỉ hiển thị với vai trò có quyền: đã thu, đã xác nhận nộp, đang chờ xác nhận và phần chưa được xác nhận nộp. Phiếu nộp nhiều vận đơn được phân bổ theo giao dịch, không cộng cả phiếu vào từng Shop. Số đang chờ là một phần của số chưa xác nhận, không cộng hai chỉ số này.
- Có thao tác nhanh theo vai trò, cập nhật hành trình gần nhất, và Làm mới để đọc lại dữ liệu trình duyệt. Các chỉ số đều tính trên tập vận đơn đang lọc, không phải dòng tiền phát sinh riêng trong khoảng ngày.

Kiểm thử dashboard: số liệu seed, đơn nhiều kiện, giờ Việt Nam, bộ lọc thời gian/Shop/kho/trạng thái, kỳ rỗng, kỳ theo tháng, phân bổ COD và phạm vi của toàn bộ vai trò. Đã xem màn hình quản lý trên Chrome và xác nhận liên kết hàng chờ mở hồ sơ. Chưa kiểm tra trực tiếp dashboard mới trên màn hình mobile.

## Chuẩn bố cục dùng chung

`dist/design-system.css` là nguồn quy tắc chung cho bố cục, được nạp sau `styles.css`. Khi thêm hoặc sửa màn hình, dùng lại thành phần và biến tại đây để tránh mỗi phân hệ có một bộ khoảng cách riêng.

- Thang khoảng cách: 4, 8, 12, 16, 20, 24, 32 px. Khung nội dung rộng tối đa 1440 px; thanh công cụ trên cùng và phần thân dùng chung lề 32/24/16 px theo màn hình.
- Chữ: tiêu đề trang 24 px (mobile 22 px), tiêu đề khối 16 px, nội dung 14 px, nhãn phụ 12–13 px. Mỗi trang chỉ có một `h1`; mã bản ghi trong trang chi tiết là `h2`.
- Khối thông tin có cùng padding, tiêu đề và khoảng cách. Chỉ số chia 4 cột trên desktop và 2 cột trên màn hình nhỏ. Menu bên trái thu gọn dưới 1024 px.
- Bảng giữ độ rộng tối thiểu theo loại cột. Mã và ngày không ngắt vụn; số lượng, số tiền căn phải. Bảng rộng cuộn bên trong, không đẩy cả trang tràn ngang. Shipper và nhân viên lấy hàng có dạng danh sách thẻ trên mobile.
- Biểu mẫu chia 2 cột đều nhau, chuyển 1 cột dưới 600 px. Nhãn liên kết với ô nhập. Hộp thoại dài cuộn phần nội dung, giữ nút thao tác nhìn thấy; nút trên mobile cao tối thiểu 44 px.

Đã kiểm tra trong trình duyệt ngày 08/12/2026: các phân hệ nghiệp vụ và trang chi tiết ở 1366 px, danh sách và trang đại diện ở 375 px, cấu hình ở 768/1920 px, biểu mẫu tạo vận đơn trên desktop/mobile, tra cứu công khai và tác vụ Shipper. Không ghi nhận tràn ngang toàn trang hoặc lỗi JavaScript trong các lượt kiểm tra này. Việc kiểm tra không thay thế kiểm thử mọi dữ liệu thực tế và thiết bị.
