# FAMI Ship

## AI với khóa Gemini riêng cho từng người

Chạy local, mở pet bằng tài khoản SHOP, nhập khóa Gemini và bấm Lưu khóa. Backend lưu mã hóa theo tài khoản, dùng lại sau khi khởi động lại. Xem [hướng dẫn cấu hình và chạy cho cả nhóm](backend/docs/ai/KHOA_RIENG_VA_CHAY_LOCAL.md). Thành viên mới chạy `npm run ai:setup` trong backend, tạo/migrate database rồi chạy backend và Vite.

Bản web một trang dựng theo tài liệu `NELMS_Dac_ta_he_thong_va_huong_dan_xay_dung_UI.md`. Có các vai trò Shop, Nhân viên lấy hàng, Nhân viên kho, Điều phối, Shipper, Kế toán, Quản lý, Quản trị và trang tra cứu công khai.

## Cách sử dụng bot AI tạo vận đơn

### Khởi động và mở chatbot

Sau khi hoàn thành [cấu hình lần đầu](backend/docs/ai/KHOA_RIENG_VA_CHAY_LOCAL.md), nhấp đúp **[start-fami.cmd](start-fami.cmd)** tại thư mục gốc. File tự khởi động PostgreSQL, backend, giao diện và mở **http://127.0.0.1:4173**. Nếu dùng database Docker, mở Docker Desktop trước.

Đăng nhập tài khoản **SHOP** đã liên kết với Shop đang hoạt động và có quyền tạo đơn. Nhấn pet **Chuppee Giáng sinh** để mở chatbot; nhấn lại pet hoặc nút **−** để thu gọn. Tài khoản quản lý/admin không hiện pet dành cho Shop.

### Nhập API key riêng

1. Lần đầu mở chatbot, nhập key của bạn vào ô **API key Gemini của bạn** rồi bấm **Lưu khóa**.
2. Backend lưu khóa mã hóa theo tài khoản đăng nhập; mở lại trang, đăng xuất hoặc khởi động lại ứng dụng vẫn giữ khóa. Không cần ghi Gemini key vào mã nguồn hay đưa lên Git.
3. Muốn thay khóa, nhấn **Khóa Gemini**, nhập khóa mới và lưu. **Xóa khóa đã lưu** chỉ xóa khỏi backend, không thu hồi khóa trên Google.

Lưu khóa thành công chưa xác nhận khóa có dùng được với Gemini; hệ thống kiểm tra khi gửi mô tả đơn đầu tiên. Giữ `backend/.env` cùng database để đọc được các khóa đã lưu.

### Soạn đơn và điền biểu mẫu

1. Nhập thông tin người nhận, số điện thoại, địa chỉ, hàng hóa, khối lượng và tiền thu hộ nếu có. Ví dụ dữ liệu thử nghiệm:

   > Gửi Nguyễn An, SĐT 0987654321, số 3 đường Thanh Nhàn, Hà Nội. Một hộp bánh nặng 500g, thu hộ giúp mình 1 triệu 2.

2. Nhấn **Enter** hoặc nút gửi; **Shift+Enter** để xuống dòng. Chờ AI trả bản nháp.
3. Kiểm tra các trường AI nhận diện, nhất là số điện thoại, COD và địa chỉ. AI hỗ trợ cách viết tự nhiên/viết tắt nhưng có thể hiểu sai; bổ sung thông tin còn thiếu và xác nhận mã khu vực theo danh mục của hệ thống.
4. Bấm **Điền vào biểu mẫu** để đưa bản nháp vào màn hình tạo vận đơn. Phần người gửi và nguồn đơn lấy thông tin Shop đăng nhập nếu hồ sơ có đủ dữ liệu; kiểm tra lại các trường còn trống. Dữ liệu người dùng đã sửa trên mẫu được giữ lại.
5. Kiểm tra và hoàn thiện biểu mẫu rồi bấm lưu/tạo vận đơn. **Điền vào biểu mẫu chưa lưu vận đơn.** Nếu đóng biểu mẫu khi chưa lưu, bạn có thể mở chatbot và bấm điền lại.

### Khi AI không dùng được

- **Chưa có khóa/khóa bị từ chối:** nhập hoặc thay key trong chatbot.
- **Hết quota:** xem thông báo và thời điểm thử lại, bấm **Kiểm tra hạn mức** khi cần; ứng dụng không tự mua thêm quota hay nâng gói. Có thể chọn **Nhập tay** để tiếp tục tạo đơn.
- **Thiếu dữ liệu Shop hoặc mã khu vực:** nhờ quản trị cập nhật hồ sơ/danh mục; AI không tự tạo các dữ liệu này.
- **Lỗi đăng nhập 501:** dùng `start-fami.cmd` hoặc Vite theo hướng dẫn, không chạy giao diện bằng Python `http.server`.

Đóng tab trình duyệt không tắt các dịch vụ chạy nền. Hướng dẫn cài đặt, cấu hình và xử lý lỗi chi tiết nằm trong [tài liệu chạy local với key riêng](backend/docs/ai/KHOA_RIENG_VA_CHAY_LOCAL.md).

## Bản giao diện đang dùng

`dist/` chứa UI cũ trước phần giao diện của Hùng, gồm HTML, CSS và JavaScript. Vite dùng trực tiếp `dist/index.html` làm điểm vào; lệnh build tạo bản phát hành ở `build/`. Logic kho/vận tải của Hiếu và giao hàng/COD của Hùng vẫn nằm trong `dist/core.js` và `dist/warehouse/`.

`FAMI-Ship-product/` là bản demo độc lập của Sang cùng schema nháp và bộ kiểm thử. Mã React của nhánh giao diện trước đây còn trong lịch sử Git và nhánh `feat/fami-ship-ux-refresh`, không nằm trong bản đang dùng.

## Chạy với Vite

Cài Node.js 24+, rồi chạy tại thư mục repository:

```powershell
npm ci
npm run dev
```

Trước khi đăng nhập, khởi động PostgreSQL và backend theo [hướng dẫn backend](backend/README.md). Với cơ sở dữ liệu mới, chạy `npm run db:bootstrap` trong `backend/` để tạo duy nhất một quản trị viên. Lệnh in mật khẩu ngẫu nhiên một lần; các tài khoản còn lại được quản trị viên tạo trong mục **Tài khoản** với mật khẩu riêng.

Mở `http://127.0.0.1:4173` và nhập tên đăng nhập, mật khẩu. Vite chuyển các yêu cầu `/api` đến backend ở cổng 3300. Tài khoản, danh mục, vận đơn, kiện, nhiệm vụ vận hành, COD và đối soát đều được lưu trong PostgreSQL. Với DB mới, quản trị viên tạo Shop, kho, vùng, tuyến và phương tiện ở **Phạm vi dữ liệu**, rồi tạo tài khoản nghiệp vụ ở **Tài khoản**.

```powershell
npm test
npm run build
npm run preview
```

`npm test` chạy kiểm thử bản đang dùng trong `tests/` và `delivery-tests.mjs`. `npm run preview` phục vụ bản build trên cùng địa chỉ sau khi dừng máy chủ dev.

Các kế hoạch, báo cáo review và log cũ trong `docs/superpowers/plans/` giữ đường dẫn tại thời điểm ghi nhận; tệp kiểm thử hiện nằm trong `tests/`.

Các sửa sau kiểm tra độc lập ngày 14/12/2026: lấy hàng có kết quả từng kiện và phân công lấy lại phần thiếu; kho nguồn/nhân viên được kiểm theo vùng và tình trạng hoạt động; sửa địa chỉ đồng bộ tỉnh/quận; Shop có thể hủy sau phân công nhưng trước lấy. Phiếu chờ kiểm tra phân biệt ghi chú với kết luận, Quản lý xử lý sai lệch theo quyền; hoàn qua trung chuyển có thao tác phân loại và hỗ trợ bên nhận `SHOP/SENDER`. Mã vẫn duy nhất qua mốc 999; thay đổi trạng thái tổng hợp vận đơn có lịch sử riêng. Xem [kết quả kiểm tra và bằng chứng hồi quy](docs/kiem-tra-doc-lap.md).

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

## Trợ lý AI đã hợp nhất

Pet Giáng sinh và API tạo bản nháp chạy trong `dist/` + `backend/` tại gốc repository. Xem [hướng dẫn cấu hình, quota và kiểm thử](backend/docs/ai/TICH_HOP_VA_VAN_HANH.md). Bản `FAMI-Ship-product/` là bản demo cũ, không phải frontend/backend được Vite chạy.

## Khởi động nhanh trên Windows

Sau khi cài dependencies, cấu hình `.env` và khởi tạo/migrate database lần đầu, nhấp đúp `start-fami.cmd` ở thư mục gốc repo. File tự bật PostgreSQL, backend và Vite, kiểm tra kết nối rồi mở trang đăng nhập. Không cần build khi chạy bằng Vite.

Launcher dùng lại database tại `backend/.runtime/postgres` nếu có; nếu không, dùng PostgreSQL đã chạy hoặc Docker Compose (cần mở Docker Desktop trước). Không reset/seed dữ liệu. Nếu báo cổng 4173 đang bị chiếm bởi Python, dừng tiến trình Python cũ rồi chạy lại. Các tiến trình chạy nền; đóng tab không dừng dịch vụ. Log nằm trong `backend/.runtime/`.

### Chuppee: Gemini và OpenAI

Mở **Khóa AI**, dán API key Gemini hoặc OpenAI rồi lưu. Backend tự nhận diện khóa OpenAI có tiền tố `sk-`; mỗi tài khoản dùng một khóa tại một thời điểm. Có thể thay khóa để chuyển nhà cung cấp. Khóa OpenAI đã lưu trước bản cập nhật cũng được nhận diện khi gửi yêu cầu.

OpenAI mặc định dùng `gpt-4.1-mini`; đổi bằng `OPENAI_MODEL` trong môi trường backend. Chế độ khóa server hỗ trợ `AI_PROVIDER=openai`, `AI_KEY_MODE=server`, `OPENAI_API_KEY`. Khởi động lại backend sau khi thay cấu hình. Cần API key của OpenAI Platform có hạn mức sử dụng API.
