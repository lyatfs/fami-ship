# FAMI Ship — bản mẫu giao diện sản phẩm

Bản web một trang dựng theo tài liệu `NELMS_Dac_ta_he_thong_va_huong_dan_xay_dung_UI.md`. Có các vai trò Shop, Nhân viên lấy hàng, Nhân viên kho, Điều phối, Shipper, Kế toán, Quản lý, Quản trị và trang tra cứu công khai.

## Chạy local

Cài Node.js 20.19+ hoặc 22.12+, sau đó chạy trong thư mục `fami-ship/`:

```sh
npm ci
npm run dev
```

Mở [http://localhost:4173](http://localhost:4173). Chọn tài khoản mẫu trên màn hình đăng nhập với mật khẩu demo `demo123`. Dùng đúng hostname và cổng bạn từng dùng nếu muốn mở lại dữ liệu demo đã lưu trên trình duyệt. Vite lắng nghe trên `127.0.0.1`. Sau khi cài thư viện, cả build và ứng dụng đều chạy local.

```sh
npm test         # Luồng nghiệp vụ, dashboard, 14 ca giao/hoàn/sự cố và dữ liệu JSON
npm run build    # Tạo bản chạy trong build/
npm run preview  # Xem bản build qua cùng địa chỉ localhost
npm run format   # Định dạng mã nguồn
npm run format:check
```

## Mã nguồn

- `src/App.jsx` và `src/workspace/` nối các phân hệ, phiên demo, điều hướng, bộ lọc, thông báo và thao tác.
- `src/features/` chứa màn hình React theo nhóm nghiệp vụ.
- `src/domain/actions/` chứa thao tác theo nhóm nghiệp vụ. `perform.js` điều phối thao tác, ghi audit và trả kết quả. `core.js` xuất API dùng chung.
- `src/ui/` chứa thành phần Fluent 2, theme, bố cục và Animated Group. Thành phần chuyển cảnh được nhập từ [Motion Primitives](https://motion-primitives.com/docs/animated-group) theo giấy phép đính kèm bên cạnh mã.

## Phạm vi bản mẫu

Giao diện có các phân hệ hợp nhất từ 34 màn hình đặc tả: tổng quan, vận đơn, lấy hàng, tiếp nhận kho, tồn kho, chuyến, giao hàng, hoàn hàng, sự cố, COD, nộp tiền, đối soát, báo cáo, tài khoản, phân quyền và phạm vi dữ liệu. Có lọc, tìm kiếm, phân trang, chi tiết, lịch sử trạng thái và thao tác chuyển trạng thái theo vai trò.

Đây là bản mẫu tương tác để duyệt sản phẩm. Đăng nhập, phân quyền và dữ liệu chỉ chạy trong trình duyệt; chưa có Backend, cơ sở dữ liệu, API, xác thực thật, tải tệp bằng chứng hoặc thanh toán thật. Luồng vận chuyển hoàn được mô phỏng qua các bước duyệt, xuất, nhận, bàn giao; chưa gắn chuyến vận tải chiều về. Công thức phí, danh mục dịch vụ, ma trận quyền chi tiết, giới hạn lần giao, xử lý COD thiếu và công thức báo cáo cần được nhóm nghiệp vụ chốt trước khi xây hệ thống vận hành.


## Giao diện FAMI Ship

Shipper có thể chọn nhiều COD còn dư trong cùng một lần nộp. Demo phân bổ từ trên xuống khi nộp thiếu, giữ phần nộp thừa dưới dạng chênh lệch và chống tạo lại phiếu khi gửi lại cùng mã yêu cầu. Báo cáo cộng các dòng được Kế toán xác nhận và thuộc phạm vi vận đơn. Vận đơn thuộc đợt đã duyệt tiếp tục được giữ khi đợt có tranh chấp.

Nhận diện FAMI Ship áp dụng cho trang đăng nhập, menu, tiêu đề trình duyệt, favicon, tra cứu công khai và tên file CSV. Khóa dữ liệu cũ được giữ để không mất dữ liệu mẫu đã thao tác.

Menu phân nhóm Đơn hàng, Kho & vận tải, Giao hàng, Tài chính và Cấu hình. Các danh sách có tab trạng thái, từ khóa, khoảng ngày, lưu bộ lọc riêng theo tài khoản, ẩn/hiện cột và xuất CSV. Nhấn vùng trống trên dòng để chọn, hoặc dùng Tab đến nút chọn dòng và nhấn Space. Có thể chọn cả trang. Khi có dòng được chọn, nút Xuất CSV xuất tập đã chọn. Switch Bộ lọc khác mở panel khoảng ngày và cột hiển thị. Quyền xem được bật/tắt bằng switch, còn khoản COD và cột hiển thị có viền cùng dấu chọn khi được chọn.

Tham khảo cấu trúc tương tác từ tài liệu chính thức Sapo:
- https://help.sapo.vn/quan-ly-danh-sach-van-don
- https://help.sapo.vn/xem-danh-sach-don-va-thao-tac-nhanh-hang-loat-don-hang

Giao diện sử dụng nhận diện riêng của FAMI Ship. Các quy tắc và vai trò logistics tiếp tục theo đặc tả gốc.

## Dashboard Trung tâm vận hành

Mở **Dashboard** trên menu để vào `#overview`. Số liệu và biểu đồ vận đơn nằm cùng vùng theo dõi, bên cạnh là hàng chờ xử lý. Trên điện thoại, nhấn **Bộ lọc** để mở các điều kiện lọc.

- Lọc đồng thời ngày tạo vận đơn, Shop, kho hiện tại và trạng thái tổng hợp. Ngày báo cáo dùng giờ Việt Nam. Bộ lọc được giới hạn theo phạm vi tài khoản; Đặt lại xóa toàn bộ điều kiện.
- Số vận đơn, số đơn giao đủ tất cả kiện, tồn kho và kiện giao thất bại được đếm từ trạng thái hiện tại. Không sử dụng tỷ lệ thành công hoặc KPI chưa được nhóm nghiệp vụ xác nhận.
- Biểu đồ số đơn theo ngày (theo tháng nếu kỳ dài hơn 31 ngày), kèm bảng số liệu. Bấm cột, thanh trạng thái hoặc kho để lọc dashboard.
- Hàng chờ gồm các hồ sơ sự cố, hoàn, lấy/giao, sai lệch nhận kho, nộp COD và đối soát mà tài khoản được phép mở. Có mở chi tiết và mở rộng toàn bộ danh sách.
- COD chỉ hiển thị với vai trò có quyền: đã thu, đã xác nhận nộp, đang chờ xác nhận và phần chưa được xác nhận nộp. Phiếu nộp nhiều vận đơn được phân bổ theo giao dịch, không cộng cả phiếu vào từng Shop. Số đang chờ là một phần của số chưa xác nhận, không cộng hai chỉ số này.
- Có thao tác nhanh theo vai trò, cập nhật hành trình gần nhất, và Làm mới để đọc lại dữ liệu trình duyệt. Các chỉ số đều tính trên tập vận đơn đang lọc, không phải dòng tiền phát sinh riêng trong khoảng ngày.

Kiểm thử dashboard: số liệu seed, đơn nhiều kiện, giờ Việt Nam, bộ lọc thời gian/Shop/kho/trạng thái, kỳ rỗng, kỳ theo tháng, phân bổ COD và phạm vi của toàn bộ vai trò.

## Giao diện và module

- `src/ui/theme.js` dùng nền chàm, mint pastel cho thao tác, lavender cho biểu đồ và trạng thái focus, màu đào cho cảnh báo. Bảng màu áp dụng qua token Fluent 2 cho cả màn hình lẫn hộp thoại. Quy tắc trình bày nằm trong `src/ui/styles/`.
- `src/workspace/useRouteNavigation.js` giữ màn hình đang xem đến khi phân hệ mới sẵn sàng. Chuyển cảnh dùng độ mờ trong khoảng 365 ms, giữ menu và thanh công cụ tại chỗ. Khi đang cuộn sâu hoặc trình duyệt thiếu View Transition, màn mới hiện dần trong 250 ms. Hiệu ứng tôn trọng tùy chọn giảm chuyển động của hệ điều hành.
- `src/features/operations/` và `src/features/finance/` chứa các màn hình tải theo đường dẫn. `src/features/forms/` chứa biểu mẫu theo nghiệp vụ.
- `public/data/demo.json` là dữ liệu nạp lúc mở app, gồm 210 vận đơn, 220 kiện, 770 mốc hành trình, 20 phiếu nộp và 20 đợt đối soát. Tên, địa chỉ và số liên hệ đều là dữ liệu giả lập. Các số liên hệ mẫu trong hai tệp JSON bắt đầu bằng `00`. Bản lưu trên trình duyệt được bổ sung các hồ sơ mẫu theo mã riêng và giữ các chỉnh sửa đã có.
- `src/domain/fixtures/test.json` giữ 21 vận đơn gốc cho kiểm thử hồi quy.
- Prettier dùng độ rộng trình bày 96 ký tự trong `.prettierrc.json`.
