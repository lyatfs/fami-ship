# Kho, phân loại và vận tải liên tỉnh

Triển khai trong ứng dụng chung ở `dist`, theo `Report/yeucau.tex`, `Report/quytac.tex`, `Report/interface.tex`, PDF báo cáo `Downloads/main.pdf` và yêu cầu gốc mục 3.3. Giữ khóa `nelms-demo-v2`, vai trò, đường dẫn, mã `PN`/`CH`/`BG` và cấu trúc `receipts`, `tracking`, `returns`, `trips[].parcels` có sẵn.

## Cách chạy và thao tác

Chạy `serve.cmd`, mở `http://localhost:4173`; mật khẩu demo `demo123`.

1. Nhân viên lấy hàng ghi kết quả thành công và bàn giao. Nhân viên kho mở **Tiếp nhận hàng**, chọn nguồn, kiểm mã, nhập tình trạng và số đo thực tế. Mã lạ được ghi trên phiếu, không tạo kiện. Chốt đối chiếu để ghi thiếu; kiện thiếu đến muộn được nhận bổ sung, giữ lịch sử thiếu.
2. Nhân viên kho dùng **Tồn kho & phân loại** để cân đo bổ sung, ghi vị trí lưu và phân loại. Kho giao được tra từ tỉnh/quận và vùng phục vụ. Chọn tuyến bằng Dijkstra theo tổng `estimatedtraveltime` nhỏ nhất, sau đó ít chặng hơn và mã tuyến đầu nhỏ hơn. Thời gian danh mục dùng phút; kích thước kiện dùng cm, khối lượng kg, thể tích xe m³.
3. Điều phối quản lý danh mục kho/vùng/tuyến/xe trong mục danh mục của tồn kho. Sửa kho/vùng theo kho được phân công, sửa tuyến theo kho đi; phương tiện không gắn phạm vi kho. Quản lý xem danh mục và xử lý sự cố theo chức năng chung.
4. Điều phối tạo chuyến với cả giờ đi/đến, gán các kiện cùng chặng, rồi **Chốt danh sách / Sẵn sàng**. Nhân viên kho xác nhận xếp từng kiện. Xuất chuyến chỉ thành công khi đủ kiện đã xếp, đủ sức chứa, đúng lịch và không có sự cố chặn. Các bước gán/sẵn sàng/xếp/xuất đều kiểm tra lại điều kiện và tuyến hiện hành.
5. Xác nhận chuyến đến giữ kiện trên chuyến cho đến khi kho nhận kiểm đếm riêng từng kiện. Kho trung chuyển phân loại lại; kho đích chỉ đưa kiện sang chờ giao sau thực nhận hợp lệ. Kiện hư hỏng tại kho đích cần xử lý sự cố rồi giải phóng.
6. Yêu cầu hoàn đã duyệt được phân loại theo kho nhận hoàn và đi qua cùng luồng chuyến. Qua kho trung chuyển vẫn giữ `RETURN_IN_TRANSIT`; giữ nguyên kho đích chiều đi. Tại kho hoàn, lập phiếu `PENDING`, sau đó ghi kết quả bàn giao. Chỉ `CONFIRMED` đồng thời chuyển yêu cầu sang `COMPLETED` và kiện sang `RETURNED`; phiếu từ chối không kết thúc yêu cầu.

Hủy yêu cầu hoàn chỉ trước xuất phát. Kiện còn thuộc chuyến phải được kho dỡ và điều phối bỏ khỏi danh sách trước khi phân công giao lại. Hủy chuyến cần lý do và không được bỏ qua việc dỡ thực tế. Không sửa phiếu bàn giao đã chốt hoặc đổi đầu/cuối tuyến đã có lịch sử chuyến.

Nhận lại giao thất bại ghi `DeliveryTask.returnedtofacilityat` và `returnedtofacilitybyusercode`, không tạo phiếu kho thiếu nguồn. Các quyền xuất/đến trong logic tiếp tục chấp nhận `WAREHOUSE`/`DISPATCH` như code cũ; giao diện hướng thao tác điều hành chuyến về Điều phối.

## Kiểm thử và truy vết

```powershell
node --test tests/*.mjs
```

Sau kiểm tra độc lập 14/12/2026, kết quả lấy từng kiện được lưu trong `pickupTaskParcels`; danh sách bàn giao/nhận kho chỉ gồm kiện lấy thành công, còn phần thất bại có thể phân công lấy lại riêng. `PickupTask.handoverat` giữ thời điểm bàn giao. Tại kho trung chuyển chiều hoàn, chọn **Phân loại / vị trí** trước khi gán chặng tiếp; chỉ dùng **Giải phóng kiện** ở kho đích/kho nhận hoàn khi đủ điều kiện. Ghi chú phiếu `PENDING_REVIEW` không kết thúc xử lý; ghi chú được giữ trong lịch sử riêng của phiếu. Quản lý có thể xử lý sai lệch nhưng không xác nhận thực nhận thay nhân viên kho. Các sự kiện mới có `eventscope`; thay đổi trạng thái vận đơn được hệ thống tổng hợp và ghi lịch sử trong cùng giao dịch mô phỏng. Không bổ sung lịch sử giả cho dữ liệu cũ.

| Quy tắc | Kiểm chứng |
|---|---|
| BR-KH-01..04: nguồn, thực nhận, sai lệch, nhận lặp | `tests/receiving-tests.mjs`: XOR, nhiều kiện, mã lạ, chờ kiểm tra, chốt thiếu, nhận muộn và nhận lặp |
| BR-KH-05: phân loại | `tests/warehouse-tests.mjs`, `tests/transport-tests.mjs`: vùng duy nhất, tuyến hoạt động, sự cố, lựa chọn theo thời gian và phân xử hòa |
| BR-KH-06: sức chứa | `tests/transport-tests.mjs`: thiếu thực đo, quá cân/thể tích, kiểm tra lại trước sẵn sàng và xuất |
| BR-KH-07..09: gán, xe, lịch và khóa chuyến | `tests/transport-tests.mjs`: cùng kiện trên hai chuyến, chuyến đến chưa dỡ, lịch trùng, xe còn chạy, khóa thêm, dỡ/bỏ/hủy |
| BR-KH-10: trung chuyển, kho đích và giao lại | `tests/receiving-tests.mjs`, `tests/warehouse-integration-tests.mjs`, `tests/tests.mjs` |
| BR-KH-11..12: hoàn và bàn giao | `tests/warehouse-integration-tests.mjs`, `tests/warehouse-tests.mjs`: hoàn hai chặng, hủy trước xuất, phiếu chờ, từ chối, xác nhận và chốt phiếu |
| BR-KH-13..14: quyền, phạm vi, trạng thái và lịch sử | Các test handler; `tests/warehouse-integration-tests.mjs` kiểm tra đầu vào `perform()` không bị sửa cả khi thành công lẫn từ chối; `tests/warehouse-ui-tests.mjs` kiểm tra biểu mẫu/nút theo vai trò |
| Hồi quy các phần khác | `tests/tests.mjs`, `tests/dashboard-tests.mjs` |

Kiểm tra bổ sung trên Edge ngày 14/12/2026 tại cổng thử riêng 4174: Shop đổi/lưu/mở lại HN/BD; nhân viên lấy lưu hai kết quả SUCCESS/FAILED và bàn giao có thời điểm; kho Đà Nẵng phân loại kiện hoàn đã thực nhận, lưu vị trí/chặng RTDNHN; Điều phối gán được kiện lên chuyến tiếp; Quản lý ghi chú phiếu vẫn pending và còn nút kết luận. Dữ liệu đầu vào được chuẩn bị qua handler; chưa chạy tay toàn bộ hành trình hoàn tới bàn giao SENDER hoặc kiểm lại mobile. Test UI mới chạy callback submit/change thật và đưa payload vào handler; test tích hợp kiểm toàn hành trình ở cấp logic. Bằng chứng và giới hạn chi tiết nằm trong [báo cáo sau sửa](kiem-tra-doc-lap.md).

## Phạm vi và điểm chưa được tài liệu chốt

- Đây vẫn là mô phỏng frontend. `perform()` thực thi trên bản sao rồi mới lưu; chưa có giao dịch CSDL, khóa đồng thời nhiều tab, API hoặc phân quyền máy chủ.
- Kho hiện tại trùng kho cần đến: PDF mục phân loại ghi rõ `StatusTransition` chưa có chuyển đổi và đang chờ nhóm thống nhất. Ứng dụng giữ trạng thái hiện tại, hiển thị thông báo; không tự thêm `AT_SOURCE_FACILITY → AT_DESTINATION` hoặc `RETURN_APPROVED → AT_RETURN_FACILITY`.
- Giữ dữ liệu đã lưu. Chỉ bổ sung danh mục còn thiếu, không tự suy ra thực đo hoặc tạo chứng từ lịch sử cho dữ liệu cũ. Các mẫu/phiên cũ thiếu số đo phải cân đo bổ sung; kiện đang gán/xếp phải được dỡ và bỏ khỏi chuyến theo quy trình trước khi cân đo lại. Thiếu xác nhận thực nhận phải hoàn tất nguồn bàn giao hợp lệ.
- `handoverproof` tiếp tục tùy chọn theo code và yêu cầu gốc. Giả định bắt buộc bằng chứng trong PDF báo cáo cũ không được dùng để thay đổi quy ước này.
- Các file `*-control.js`, `entities.js`, `patterns.js` có trước trong `dist/warehouse` được giữ nguyên. Runtime dùng các file `*-actions.js` để tương thích cấu trúc hiện tại. `nextroutecode`, `nextfacilitycode`, `storagelocation` phục vụ giao diện mô phỏng; tuyến được kiểm tra lại khi thao tác, không dùng bộ nhớ đệm này thay quy tắc nghiệp vụ.
