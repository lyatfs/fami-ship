# FAMI Ship

Bản web một trang dựng theo tài liệu `NELMS_Dac_ta_he_thong_va_huong_dan_xay_dung_UI.md`. Có các vai trò Shop, Nhân viên lấy hàng, Nhân viên kho, Điều phối, Shipper, Kế toán, Quản lý, Quản trị và trang tra cứu công khai.

## Dùng trợ lý tạo vận đơn

Nếu máy đã có dữ liệu, chạy `npm run db:migrate` trong `backend/` để cập nhật bảng hạn mức và khóa AI. Giữ nguyên cấu hình khóa máy chủ hiện tại hoặc bật [khóa riêng theo tài khoản](backend/docs/ai/KHOA_RIENG_VA_CHAY_LOCAL.md) bằng `npm run ai:setup` trong `backend/` rồi khởi động lại API.

1. Trên Windows, sau khi cài đặt và cấu hình lần đầu, mở [start-fami.cmd](start-fami.cmd) để chạy ứng dụng tại `http://127.0.0.1:4173`. Nếu dùng PostgreSQL qua Docker, mở Docker Desktop trước.
2. Đăng nhập tài khoản Shop, mở Chopper. Nếu dùng khóa cá nhân, nhập khóa Gemini hoặc OpenAI và bấm **Lưu khóa**. Nút **Khóa AI** cho phép thay hoặc xóa khóa.
3. Thử câu “Gửi cho Nguyễn Văn An, 0987654321, 175 Ngõ Quỳnh, Hà Nội, 2 chiếc áo, nặng 500g, thu hộ 450k.” Trả lời câu hỏi bổ sung nếu còn thiếu thông tin.
4. Chopper tự mở biểu mẫu và điền các ô đã đọc được. Mở lại Chopper trên biểu mẫu và nhập “Đổi thu hộ thành 420k” để sửa COD. Các ô đã sửa tay được giữ nguyên.
5. Kiểm tra thông tin rồi bấm **Xác nhận tạo vận đơn**. Đóng hoặc hủy biểu mẫu sẽ xóa ngữ cảnh. Backend chỉ lưu đơn sau khi bạn xác nhận.

Chopper nhận dạng khóa OpenAI theo tiền tố `sk-`. Với khóa máy chủ, đặt `AI_PROVIDER=openai`, `AI_KEY_MODE=server` và `OPENAI_API_KEY` trong môi trường backend. Dùng `OPENAI_MODEL` để thay model mặc định `gpt-4.1-mini`. Khởi động lại API sau khi thay cấu hình.

Chopper chỉ gửi câu mới nhất đã che số điện thoại đến nhà cung cấp. Khi mất kết nối, Chopper có thể tách thông tin bằng quy tắc cục bộ và báo cho Shop kiểm tra. Khi hết hạn mức hoặc khóa bị từ chối, Shop có thể tiếp tục nhập tay.

## Bản giao diện đang dùng

`dist/` chứa UI cũ trước phần giao diện của Hùng, gồm HTML, CSS và JavaScript. Vite dùng trực tiếp `dist/index.html` làm điểm vào; lệnh build tạo bản phát hành ở `build/`. Logic kho/vận tải của Hiếu và giao hàng/COD của Hùng vẫn nằm trong `dist/core.js` và `dist/warehouse/`.

`FAMI-Ship-product/` là bản demo độc lập của Sang cùng schema nháp và bộ kiểm thử. Mã React của nhánh giao diện trước đây còn trong lịch sử Git và nhánh `feat/fami-ship-ux-refresh`, không nằm trong bản đang dùng.

## Chạy với Vite

Cài Node.js 24+, rồi chạy tại thư mục repository:

```powershell
npm ci
npm run dev
```

Khi chạy hoàn toàn trên máy mình, khởi động PostgreSQL và backend theo [hướng dẫn backend](backend/README.md). Với cơ sở dữ liệu mới, chạy `npm run db:bootstrap` trong `backend/` để tạo duy nhất một quản trị viên. Lệnh in mật khẩu ngẫu nhiên một lần. Quản trị viên tạo các tài khoản còn lại trong mục **Tài khoản**.

Mở `http://127.0.0.1:4173` và nhập tên đăng nhập, mật khẩu. Vite chuyển các yêu cầu `/api` đến backend ở cổng 3300. Tài khoản, danh mục, vận đơn, kiện, nhiệm vụ vận hành, COD và đối soát đều được lưu trong PostgreSQL. Với DB mới, quản trị viên tạo Shop, kho, vùng, tuyến và phương tiện ở **Phạm vi dữ liệu**, rồi tạo tài khoản nghiệp vụ ở **Tài khoản**.

```powershell
npm test
npm run build
npm run preview
```

`npm test` chạy kiểm thử bản đang dùng trong `tests/` và `delivery-tests.mjs`. `npm run preview` phục vụ bản build trên cùng địa chỉ sau khi dừng máy chủ dev.

Các kế hoạch, báo cáo review và log cũ trong `docs/superpowers/plans/` giữ đường dẫn tại thời điểm ghi nhận; tệp kiểm thử hiện nằm trong `tests/`.

Các sửa sau kiểm tra độc lập ngày 14/12/2026: lấy hàng có kết quả từng kiện và phân công lấy lại phần thiếu; kho nguồn/nhân viên được kiểm theo vùng và tình trạng hoạt động; sửa địa chỉ đồng bộ tỉnh/quận; Shop có thể hủy sau phân công nhưng trước lấy. Phiếu chờ kiểm tra phân biệt ghi chú với kết luận, Quản lý xử lý sai lệch theo quyền; hoàn qua trung chuyển có thao tác phân loại và hỗ trợ bên nhận `SHOP/SENDER`. Mã vẫn duy nhất qua mốc 999; thay đổi trạng thái tổng hợp vận đơn có lịch sử riêng. Xem [kết quả kiểm tra và bằng chứng hồi quy](docs/kiem-tra-doc-lap.md).

## Dùng backend FAMI Ship của nhóm

Nếu nhóm có sẵn trang web FAMI Ship, hãy mở trang đó và đăng nhập. Nếu dùng khóa chung, chỉ máy chạy backend cần cấu hình [khóa Gemini](backend/docs/api.md#trợ-lý-điền-vận-đơn).

Nếu muốn chạy giao diện trên máy mình và dùng backend chung, thay địa chỉ ví dụ bên dưới bằng địa chỉ HTTPS của backend FAMI Ship do nhóm cung cấp. Chạy ở thư mục gốc sau khi cài các gói bằng `npm ci`.

```powershell
$env:FAMI_API_TARGET = 'https://fami.example.org/api'
npm run dev
```

Mở `http://127.0.0.1:4174` và đăng nhập bằng tài khoản trên máy chủ chung. Vite chuyển **toàn bộ yêu cầu API** đến máy chủ này, gồm đăng nhập, tạo đơn và chatbot. Việc lưu đơn sẽ thay đổi dữ liệu của nhóm. Chỉ dùng máy chủ nhóm tin cậy. Không nhập khóa Gemini vào giao diện hay URL. Địa chỉ `127.0.0.1` luôn chỉ máy đang chạy Vite.

Để quay lại bản local, dừng Vite, chạy `Remove-Item Env:FAMI_API_TARGET` trong cùng cửa sổ PowerShell rồi chạy lại `npm run dev`. Khi đó giao diện dùng cổng 4173 và backend dùng cổng 3300.

## Phạm vi bản mẫu

Giao diện có các phân hệ hợp nhất từ 34 màn hình đặc tả: tổng quan, vận đơn, lấy hàng, tiếp nhận kho, tồn kho, chuyến, giao hàng, hoàn hàng, sự cố, COD, nộp tiền, đối soát, báo cáo, tài khoản, phân quyền và phạm vi dữ liệu. Có lọc, tìm kiếm, phân trang, chi tiết, lịch sử trạng thái và thao tác chuyển trạng thái theo vai trò.

Đăng nhập, danh mục và các màn nghiệp vụ gọi backend API và lưu trong PostgreSQL. Luồng vận chuyển hoàn đi qua chuyến vận tải, kiểm nhận từng chặng và bàn giao thực tế. Hướng dẫn module kho, phân loại và vận tải: [docs/warehouse-module.md](docs/warehouse-module.md). Dịch vụ tiêu chuẩn dùng [bảng cước và SLA mẫu có thể cấu hình](backend/docs/operations.md). Khi cập nhật từ bản cũ, chạy `npm run db:migrate` trong `backend/` trước khi khởi động API.


## Giao diện FAMI Ship

Nhận diện FAMI Ship áp dụng cho trang đăng nhập, menu, tiêu đề trình duyệt, favicon, tra cứu công khai và tên file CSV.

Menu phân nhóm Đơn hàng, Kho & vận tải, Giao hàng, Tài chính và Cấu hình. Các danh sách có tab trạng thái, từ khóa, khoảng ngày, lưu bộ lọc riêng theo tài khoản, chọn nhiều dòng, ẩn/hiện cột và xuất CSV theo dữ liệu đang lọc hoặc đang chọn.

Tham khảo cấu trúc tương tác từ tài liệu chính thức Sapo:
- https://help.sapo.vn/quan-ly-danh-sach-van-don
- https://help.sapo.vn/xem-danh-sach-don-va-thao-tac-nhanh-hang-loat-don-hang

Giao diện sử dụng nhận diện riêng của FAMI Ship. Các quy tắc và vai trò logistics tiếp tục theo đặc tả gốc.

## Dashboard Trung tâm vận hành

Nhấn **Trung tâm vận hành** hoặc **Dashboard** trên menu để mở `#overview`. Dashboard thay thế tổng quan đơn giản trước đây, giữ đường dẫn cũ và dữ liệu đã lưu.

- Lọc đồng thời ngày tạo vận đơn, Shop, kho hiện tại và trạng thái tổng hợp. Ngày báo cáo dùng giờ Việt Nam. Bộ lọc được giới hạn theo phạm vi tài khoản; Đặt lại xóa toàn bộ điều kiện.
- Số vận đơn, số đơn giao đủ tất cả kiện, tồn kho và kiện giao thất bại được đếm từ trạng thái hiện tại. Tỷ lệ thành công, tỷ lệ đúng hạn và số đơn quá hạn được tổng hợp trong PostgreSQL.
- Biểu đồ số đơn theo ngày (theo tháng nếu kỳ dài hơn 31 ngày), kèm bảng số liệu. Bấm cột, thanh trạng thái hoặc kho để lọc dashboard.
- Hàng chờ gồm các hồ sơ sự cố, hoàn, lấy/giao, sai lệch nhận kho, nộp COD và đối soát mà tài khoản được phép mở. Có mở chi tiết và mở rộng toàn bộ danh sách.
- COD chỉ hiển thị với vai trò có quyền: đã thu, đã xác nhận nộp, đang chờ xác nhận và phần chưa được xác nhận nộp. Phiếu nộp nhiều vận đơn được phân bổ theo giao dịch, không cộng cả phiếu vào từng Shop. Số đang chờ là một phần của số chưa xác nhận, không cộng hai chỉ số này.
- Có thao tác nhanh theo vai trò, cập nhật hành trình gần nhất, và Làm mới để truy vấn lại dữ liệu máy chủ. Các chỉ số đều tính trên tập vận đơn đang lọc, không phải dòng tiền phát sinh riêng trong khoảng ngày.

Kiểm thử dashboard: số liệu seed, đơn nhiều kiện, giờ Việt Nam, bộ lọc thời gian/Shop/kho/trạng thái, kỳ rỗng, kỳ theo tháng, phân bổ COD và phạm vi của toàn bộ vai trò. Đã xem màn hình quản lý trên Chrome và xác nhận liên kết hàng chờ mở hồ sơ. Chưa kiểm tra trực tiếp dashboard mới trên màn hình mobile.

## Chuẩn bố cục dùng chung

`dist/design-system.css` là nguồn quy tắc chung cho bố cục, được nạp sau `styles.css`. Khi thêm hoặc sửa màn hình, dùng lại thành phần và biến tại đây để tránh mỗi phân hệ có một bộ khoảng cách riêng.

- Thang khoảng cách: 4, 8, 12, 16, 20, 24, 32 px. Khung nội dung rộng tối đa 1440 px; thanh công cụ trên cùng và phần thân dùng chung lề 32/24/16 px theo màn hình.
- Chữ: tiêu đề trang 24 px (mobile 22 px), tiêu đề khối 16 px, nội dung 14 px, nhãn phụ 12–13 px. Mỗi trang chỉ có một `h1`; mã bản ghi trong trang chi tiết là `h2`.
- Khối thông tin có cùng padding, tiêu đề và khoảng cách. Chỉ số chia 4 cột trên desktop và 2 cột trên màn hình nhỏ. Menu bên trái thu gọn dưới 1024 px.
- Bảng giữ độ rộng tối thiểu theo loại cột. Mã và ngày không ngắt vụn; số lượng, số tiền căn phải. Bảng rộng cuộn bên trong, không đẩy cả trang tràn ngang. Shipper và nhân viên lấy hàng có dạng danh sách thẻ trên mobile.
- Biểu mẫu chia 2 cột đều nhau, chuyển 1 cột dưới 600 px. Nhãn liên kết với ô nhập. Hộp thoại dài cuộn phần nội dung, giữ nút thao tác nhìn thấy; nút trên mobile cao tối thiểu 44 px.

Đã kiểm tra trong trình duyệt ngày 08/12/2026: các phân hệ nghiệp vụ và trang chi tiết ở 1366 px, danh sách và trang đại diện ở 375 px, cấu hình ở 768/1920 px, biểu mẫu tạo vận đơn trên desktop/mobile, tra cứu công khai và tác vụ Shipper. Không ghi nhận tràn ngang toàn trang hoặc lỗi JavaScript trong các lượt kiểm tra này. Việc kiểm tra không thay thế kiểm thử mọi dữ liệu thực tế và thiết bị.

## Luồng giao hàng và COD

- Điều phối phân công giao; Shipper nhập kết quả và xem lịch sử từng lần giao. Logic lưu trạng thái bắt đầu/thu hồi nhiệm vụ và giới hạn ba lần giao mỗi kiện. Kho nhận lại kiện giao thất bại và lưu người, thời điểm xác nhận.
- Quản lý có thể hủy hoàn đã duyệt trước khi kiện rời kho đích. Kho nhận hoàn xem được yêu cầu đang chuyển đến kho mình. Chỉ bàn giao đã xác nhận mới hoàn tất yêu cầu.
- API ghi nhận COD và nộp tiền theo giao dịch. Chuyển khoản đối soát chạy trong môi trường mô phỏng, có mã tham chiếu và bước xác minh lệnh đang chờ.
- Kiểm thử bản đang dùng bằng `npm test`; kiểm thử bản Sang từ `FAMI-Ship-product/` theo hướng dẫn trong thư mục đó.
