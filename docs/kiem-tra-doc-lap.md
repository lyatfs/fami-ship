# Kiểm tra độc lập module kho, vận tải và vận đơn

Ngày kiểm tra: 14/12/2026. Phạm vi: toàn bộ bản làm việc hiện tại của `Code/fami-ship`, gồm cả thay đổi chưa commit; HEAD tham chiếu `656f2c31a20f25fded5462ecf6ed1ed9970b96aa`. Đây là báo cáo kiểm tra phần mềm mô phỏng, không phải nội dung thay thế báo cáo học thuật.

**Kết quả sau sửa ngày 14/12/2026: R01–R11 đã được sửa và có bằng chứng hồi quy hành vi đúng.** Lần kiểm tra ban đầu tìm thấy 11 nhóm vấn đề (1 P1, 9 P2, 1 P3) dù bảy tệp test cũ đều đạt. Bản tích hợp cuối đạt 48 kiểm thử trong 10 tệp cùng bộ hồi quy R01–R11; kết quả soát chéo từng phần và kiểm trình duyệt được ghi bên dưới. Review tổng thể đã tìm thêm regression I01 trong vòng đời phiếu sai lệch; lỗi này được sửa và reviewer xác nhận đã xử lý. Phạm vi kết luận là các sai lệch đã liệt kê trong bản frontend mô phỏng, không phải toàn bộ hệ thống vận hành có Backend/CSDL.

## Trạng thái sau sửa

| Mã | Thay đổi đã thực hiện | Vị trí chính hiện tại | Bằng chứng hồi quy |
|---|---|---|---|
| R01 | Hoàn đã thực nhận tại trung chuyển có phân loại, lưu vị trí và chọn được trên chuyến tiếp | `dist/app.js:217` | `tests/review-ui-fixes-tests.mjs`, bộ R01–R11; Edge: phân loại RTDNHN rồi Điều phối gán thành công |
| R02 | Đọc đầy đủ số thứ tự, giữ dải mã có ngày và tránh va chạm | `dist/warehouse/common.js:20` | `tests/shipment-fixes-tests.mjs`: Shipment/Parcel/PickupTask/TrackingEvent qua 999→1001 và mã có khoảng trống |
| R03 | Đồng bộ tỉnh/quận nhận và giao; kiểm vùng phục vụ | `dist/core.js:160`, `dist/app.js:337` | Test submit thật→handler; Edge lưu rồi mở lại HN/BD |
| R04 | Kho lấy đúng vùng hoạt động, nhân viên ACTIVE/đúng kho và tỉnh; UI làm mới lựa chọn | `dist/core.js:183`, biểu mẫu `createPickup` trong `app.js` | Handler từ chối đầu vào sai và không đổi state; test lựa chọn/change callback |
| R05 | Ghi chú là sự kiện riêng; pending vẫn chờ dù marker cũ; phiếu sai lệch đã phân loại chốt xử lý được, ghi chú sau đó giữ kết luận | `receiving-actions.js:170`, `dashboard.js:53` | `tests/receipt-review-fixes-tests.mjs`: pending và 5 sai lệch trực tiếp; test UI MISSING→resolved→ra queue; Edge: pending note |
| R06 | Quản lý mở được xử lý; không có quyền nhận MATCHED/DAMAGED thay kho | `dist/app.js:198`, handler `resolveReceipt` | Test UI/handler và soát chéo; Edge mở/lưu ghi chú vai trò Quản lý |
| R07 | Tách điều kiện Sửa và Hủy; hủy được PICKUP_ASSIGNED trước lấy | `dist/app.js:168` | Test UI và bộ R01–R11; vẫn chặn hủy khi có kiện đã lấy |
| R08 | Kết quả từng PickupTaskParcel; chỉ SUCCESS đổi kiện; retry chỉ phần chưa lấy | `dist/core.js:203`, `dist/app.js:344,453` | Test callback submit→perform→retry; probe nhận kho chỉ SUCCESS; Edge lưu hai kết quả khác nhau |
| R09 | Event mới có eventscope; aggregate trước/sau giao dịch có lịch sử SHIPMENT trên cả nhánh core/kho | `dist/core.js:111`, `common.js:34` | Test aggregate đổi/không đổi/từ chối, giao/hoàn một phần/đủ/hỗn hợp và scope TRIP |
| R10 | Chọn/kiểm/lưu SHOP hoặc SENDER khi tạo yêu cầu hoàn | `dist/core.js:267`, `dist/app.js:386` | Test submit SENDER→handler; test bàn giao theo loại yêu cầu, giữ luật CONFIRMED |
| R11 | Ghi và hiển thị handoverat; giữ nguyên sau kho xác nhận | `dist/core.js:225`, chi tiết pickup trong `app.js` | Test không bàn giao lặp/bảo toàn timestamp; Edge thấy thời điểm sau bàn giao |

Các dòng mã trong phần phát hiện ban đầu phía dưới là vị trí tại thời điểm kiểm tra trước sửa; bảng này chỉ vị trí của bản đã sửa.

Soát chéo sau triển khai:

- Worker tiếp nhận kiểm handler vận đơn/lấy/lịch sử: `docs/superpowers/plans/review-core-report.md`, compliance và quality đạt, có probe độc lập về manifest/retry/giao dịch.
- Worker core kiểm giao diện: `docs/superpowers/plans/review-ui-report.md`, compliance và quality đạt; đọc callback submit/change và chạy kiểm UI độc lập.
- Reviewer riêng kiểm phiếu/hàng chờ: `docs/superpowers/plans/review-receiving-report.md`, compliance và quality đạt, có probe legacy pending và phạm vi.
- Review tổng thể cuối: `docs/superpowers/plans/review-all-fixes-report.md`. Lượt đầu phát hiện I01; sau một vòng sửa và scoped re-review, reviewer xác nhận I01 **ADDRESSED**, không còn finding quan trọng chưa xử lý trong phạm vi sửa. Kết quả lượt đầu được giữ để truy vết, kết luận cuối nằm ở phần bổ sung cuối report.

I01 được sửa theo ba trường hợp: phiếu `PENDING_REVIEW` chỉ ghi chú thì vẫn chờ; phiếu sai lệch đã phân loại nhưng chưa xử lý có thể ghi kết quả/resolved để rời hàng chờ; phiếu đã xử lý chỉ bổ sung ghi chú, giữ kết luận cũ. Việc xử lý phiếu không tự đổi `Parcel` hoặc đóng `Incident`. Các phiếu sai lệch chưa rõ mã/kho hiện tại vẫn có hàng chờ theo kho nhận trong đúng phạm vi tài khoản và bộ lọc.

## Cách kiểm tra và thống nhất kết quả

Ba subagent thực hiện kiểm tra độc lập, không sửa mã nghiệp vụ:

| Reviewer | Phạm vi |
|---|---|
| `review_receiving` | Tiếp nhận, sai lệch, tồn kho, phân loại |
| `review_transport` | Chuyến, vận chuyển hoàn, bàn giao |
| `review_shipment` | Vận đơn, lấy hàng và điểm nối với kho |

Agent chính đọc lại vị trí liên quan và chạy lại các tình huống tái hiện. Phát hiện trùng được gộp. Riêng R01, reviewer tiếp nhận ban đầu đánh giá P2 vì handler gán chuyến vẫn hoạt động; sau khi đối chiếu thêm bộ lọc biểu mẫu, xác nhận người dùng không có lựa chọn gán kiện qua UI nên thống nhất P1 cho lỗi chặn luồng hoàn nhiều chặng. R04 gộp thiếu kiểm vùng và thiếu kiểm tài nguyên hiệu lực trong cùng chức năng phân công lấy. Các nhận định không đủ chứng cứ không đưa vào danh sách lỗi.

Reviewer tiếp nhận đã soát độc lập bản tổng hợp, chạy lại script và đồng ý kết luận cùng mức ưu tiên. Theo góp ý soát chéo, R01 có thêm kiểm tra: gọi phân loại trực tiếp xong thì kiện xuất hiện lại trong lựa chọn gán chuyến, xác nhận quan hệ giữa bước phân loại bị thiếu và việc UI bị chặn.

Nguồn ưu tiên:

- `Input output.pdf`: mục 2, 3.2, 3.3 và Phụ lục A. Số trang PDF bên dưới tính từ trang đầu của tệp, gồm bìa.
- `Yeu_cau_Quy_tac_chung_BTL.md`, `Nhiem_vu.md`.
- `Report/yeucau.tex`, `quytac.tex`, `usecase.tex`, `interface.tex`, `erd_bang.tex` và các nội dung liên quan.
- README và `docs/warehouse-module.md` để xác định giới hạn triển khai được công bố; các tệp này không thay thế yêu cầu gốc.

Kiểm tra runtime thực tế đi qua `core.perform()` và các `*-actions.js`. Không dùng việc tồn tại các lớp `*-control.js` làm bằng chứng rằng chức năng đó đang được ứng dụng gọi.

## Phát hiện ban đầu để truy vết

Phần này giữ nguyên mô tả lỗi trước sửa, nguồn yêu cầu và tiêu chí sửa. Trạng thái hiện tại xem bảng phía trên.

P1: ưu tiên sửa vì chặn một luồng sử dụng. P2: lỗi hoặc yêu cầu nghiệp vụ chưa đủ, cần sửa trước khi kết luận đạt thiết kế. P3: bổ sung trường dữ liệu truy vết.

### R01 — P1: Hoàn qua kho trung chuyển bị kẹt trên giao diện

- **Vị trí:** `dist/app.js:214` (`inventoryPage`), `dist/app.js:354` (`modalSpec/addTripParcel`); liên quan `dist/warehouse/receiving-actions.js:72` và `:207`.
- **Nguồn:** PDF mục 3.3.4–3.3.5; BR-KH-11; API phân loại trong `Report/interface.tex`.
- **Tái hiện:** kiện hoàn đã được nhận hợp lệ tại DN01, yêu cầu đang `IN_TRANSIT`, kho nhận hoàn HN01. Sau nhận, kiện vẫn `RETURN_IN_TRANSIT`, chưa có `nextroutecode`.
- **Thực tế:** tồn kho chỉ hiện **Giải phóng kiện**; bấm bị từ chối vì chưa ở kho nhận hoàn cuối. Không có **Phân loại / vị trí**; biểu mẫu gán chuyến tiếp theo cũng không có kiện để chọn.
- **Nguyên nhân:** giao diện coi mọi `RETURN_IN_TRANSIT` là trường hợp giữ tại đích. Bộ lọc gán chuyến lại bắt buộc có tuyến đã phân loại. Handler `sortParcel` vẫn chạy nếu gọi trực tiếp, nhưng không có thao tác UI để gọi.
- **Cách sửa:** phân biệt kiện hoàn đã nhận tại trung chuyển với kiện đang giữ ở kho hoàn cuối; hiện `sortParcel` tại trung chuyển. Chỉ hiện giải phóng khi đúng điều kiện kho đích/kho nhận hoàn. Giữ kiểm tra thực nhận và sự cố.
- **Kiểm tra sau sửa:** hoàn hai chặng qua UI: nhận trung chuyển → phân loại/lưu vị trí → chọn được kiện trong chuyến tiếp → xuất và nhận tại kho hoàn. Không chỉ gọi trực tiếp handler như kiểm thử hiện tại.

### R02 — P2: Bộ sinh mã tạo trùng sau mốc 999

- **Vị trí:** `dist/core.js:104` (`code`); dùng cho vận đơn, kiện, nhiệm vụ, lịch sử và các bản ghi khác.
- **Nguồn:** PDF mục 3.2.B yêu cầu sinh mã duy nhất; các khóa chính trong Phụ lục A.
- **Tái hiện:** dữ liệu đã có hậu tố đến 999; tạo liên tiếp hai vận đơn. Cả hai nhận cùng mã dạng `VD202612141000`. Reviewer độc lập cũng tái hiện trùng `TE1000`.
- **Nguyên nhân:** `.slice(-3)` đọc 1000 thành 000, trong khi 999 vẫn là số lớn nhất, nên lần sau lại sinh 1000; không có bước tránh va chạm.
- **Cách sửa:** đọc đầy đủ phần số thứ tự, tách đúng tiền tố có ngày, và kiểm tra mã chưa tồn tại. Có thể dùng lại cơ chế tránh va chạm của `warehouse/common.js:nextCode`, đồng thời kiểm chứng quy ước tiền tố/ngày.
- **Kiểm tra sau sửa:** sinh nhiều mã qua 999→1000→1001 cho Shipment, Parcel, PickupTask và TrackingEvent; không trùng mã cả khi dữ liệu đã lưu có khoảng trống hoặc mã trên 1000. P2 do kích hoạt ở ngưỡng dữ liệu lớn hơn mẫu hiện tại; hậu quả là mất tính duy nhất của khóa liên kết.

### R03 — P2: Đổi địa chỉ giao nhưng giữ mã vùng cũ

- **Vị trí:** `dist/core.js:149` (`editShipment`), `dist/app.js:325`; nơi dùng dữ liệu: `dist/warehouse/sorting-actions.js:66`.
- **Nguồn:** PDF mục 3.2.1 về địa chỉ/vùng phục vụ; mục 3.3.2 về xác định kho giao từ tỉnh/quận.
- **Tái hiện:** sửa địa chỉ nhận/giao của vận đơn mới từ HCM/Q1 thành Ba Đình, Hà Nội. Kể cả truyền `receiverprovincecode=HN`, `receiverdistrictcode=BD`, các mã vẫn giữ HCM/Q1.
- **Thực tế:** địa chỉ hiển thị Hà Nội nhưng phân loại tiếp tục tra vùng HCM/Q1, có thể đưa hàng về sai kho giao.
- **Nguyên nhân:** biểu mẫu thiếu tỉnh/quận; handler chỉ cập nhật bốn trường văn bản, bỏ qua các mã vùng người nhận/giao.
- **Cách sửa:** bổ sung chọn tỉnh/quận, kiểm tra vùng phục vụ và cập nhật đồng bộ địa chỉ cùng mã vùng tương ứng. Nếu chỉ cho sửa trong cùng khu vực thì phải thể hiện và kiểm tra rõ giới hạn này.
- **Kiểm tra sau sửa:** đổi vùng khi còn `CREATED`, thực hiện lấy/nhận/phân loại; kho đích phải khớp địa chỉ mới. Vẫn từ chối sửa sau thời điểm khóa theo nghiệp vụ.

### R04 — P2: Phân công lấy chưa kiểm đủ vùng và tài nguyên hiệu lực

- **Vị trí:** `dist/core.js:167` (`createPickup`), đặc biệt `:173`; `dist/app.js:326`.
- **Nguồn:** PDF mục 3.2.3, trang PDF 8–9: kho nguồn tra từ `ServiceArea`, người được giao phù hợp kho/khu vực; trạng thái danh mục/tài khoản trong mục 2 và Phụ lục A.
- **Tái hiện độc lập ba trường hợp:** (a) địa chỉ lấy CT/NK nhưng chọn HN01 và nhân viên chỉ có khu vực HN; (b) U003 bị khóa; (c) HN01 ngừng hoạt động. Cả ba vẫn tạo nhiệm vụ `ASSIGNED`.
- **Nguyên nhân:** chỉ kiểm vai trò PICKUP và kho có trong phạm vi nhân viên/điều phối; không tra vùng lấy, không kiểm `accountstatus`, không kiểm kho hoạt động.
- **Cách sửa:** xác định kho nguồn hợp lệ từ vùng `PICKUP/BOTH` đang hoạt động theo tỉnh/quận; kiểm kho tồn tại/hoạt động, tài khoản nhân viên `ACTIVE`, đúng kho và khu vực. Lọc cùng điều kiện ở UI, đồng thời giữ kiểm tra trong handler.
- **Kiểm tra sau sửa:** từ chối ba trường hợp trên mà không thay đổi trạng thái kiện; nhận trường hợp đủ điều kiện. Nhân viên bị khóa không được tiếp tục xuất hiện là lựa chọn phân công mới.

### R05 — P2: Chỉ ghi chú làm phiếu chờ kết luận bị coi đã xử lý

- **Vị trí:** `dist/warehouse/receiving-actions.js:193` (`resolveReceipt`), `dist/app.js:199`, `dist/dashboard.js:53`; lựa chọn **Chỉ ghi chú** ở `dist/app.js:345`.
- **Nguồn:** BR-KH-03/04; `Report/usecase.tex:87`: trường hợp chưa kết luận được phải chờ kiểm tra và kết luận trên chính dòng đó.
- **Tái hiện:** tạo phiếu `PENDING_REVIEW` qua luồng lấy→bàn giao→đối chiếu; mở xử lý, chọn mặc định **Chỉ ghi chú**, nhập nội dung rồi lưu.
- **Thực tế:** phiếu vẫn `PENDING_REVIEW` nhưng có `resolvedat`; nút **Kết luận đối chiếu** biến mất và phiếu bị loại khỏi hàng chờ dashboard.
- **Nguyên nhân:** thao tác ghi chú cũng luôn gán `resolution`, `resolvedbyusercode`, `resolvedat` và sự kiện kết luận; UI/hàng chờ dùng những trường này làm dấu đã xử lý.
- **Cách sửa:** tách ghi chú với kết luận. Chỉ đánh dấu kết luận khi kết quả thực sự đổi khỏi `PENDING_REVIEW`; mọi phiếu còn chờ phải tiếp tục có đường kết luận và xuất hiện trong hàng chờ phù hợp.
- **Kiểm tra sau sửa:** ghi chú xong vẫn mở được kết luận trên cùng mã phiếu; kết luận thực sự mới cập nhật trường và sự kiện đã xử lý. Thực nhận hợp lệ vẫn yêu cầu nhân viên kho.

### R06 — P2: Quản lý thiếu nút xử lý sai lệch

- **Vị trí:** `dist/app.js:199`; handler cho phép tại `dist/warehouse/receiving-actions.js:171`.
- **Nguồn:** FR-KH-05 trong `Report/yeucau.tex`, BR-KH-13.
- **Tái hiện:** Quản lý mở phiếu `PENDING_REVIEW`: không có nút xử lý. Cùng tài khoản gọi `resolveReceipt` để kết luận `MISSING` vẫn thành công.
- **Nguyên nhân:** điều kiện UI chỉ nhận vai trò `WAREHOUSE`, không khớp quyền xử lý của Quản lý trong thiết kế và handler.
- **Cách sửa:** cho Quản lý mở xử lý sai lệch, giới hạn lựa chọn theo vai trò. Giữ `MATCHED`/`DAMAGED` cần kiểm nhận thực tế bởi nhân viên kho; không mở quyền xác nhận nhập kho cho Quản lý chỉ để sửa giao diện.
- **Kiểm tra sau sửa:** Quản lý ghi kết quả/xử lý sai lệch được phép; bị từ chối nếu cố xác nhận thực nhận thay nhân viên kho.

### R07 — P2: Shop mất thao tác hủy ngay sau phân công lấy

- **Vị trí:** `dist/app.js:172`; handler có điều kiện đúng rộng hơn tại `dist/core.js:158`.
- **Nguồn:** PDF mục 3.2.1 và quy tắc `CANCELLED` trước lấy hàng trong mục 2.
- **Tái hiện:** tạo nhiệm vụ lấy cho vận đơn `CREATED`; kiện chuyển `PICKUP_ASSIGNED` nhưng chưa được lấy.
- **Thực tế:** Shop không còn nút hủy trên chi tiết; gọi `cancelShipment` trực tiếp vẫn hủy được đúng quy tắc.
- **Nguyên nhân:** UI dùng chung điều kiện `mọi kiện CREATED` cho cả sửa và hủy, dù điều kiện hai thao tác khác nhau.
- **Cách sửa:** tách điều kiện: Sửa theo quy tắc đã chốt; Hủy khi tất cả kiện còn `CREATED/PICKUP_ASSIGNED`. Giữ từ chối sau lấy và hủy nhiệm vụ lấy liên quan.
- **Kiểm tra sau sửa:** hủy được trước/sau phân công nhưng trước lấy; sau `PICKED_UP` thì không có thao tác và handler cũng từ chối.

### R08 — P2: Chưa triển khai lấy thiếu/lấy lại theo từng kiện

- **Vị trí:** `dist/core.js:182`, `dist/app.js:327`; dữ liệu cần dùng: `PickupTaskParcel.pickupresult`.
- **Nguồn:** PDF mục 3.2.4 yêu cầu phân tích lấy đủ, lấy thiếu và phải lấy lại; Phụ lục A mô hình kết quả theo kiện.
- **Tái hiện:** vận đơn có hai kiện, lấy thành công chỉ một kiện. Biểu mẫu chỉ cho kết quả toàn nhiệm vụ; handler `SUCCESS` chuyển tất cả `task.parcelcodes` sang `PICKED_UP`, không có đường ghi thành công riêng một kiện. Truyền thêm một `parcelcode` cũng bị bỏ qua.
- **Nguyên nhân:** chỉ lưu kết quả tổng trên `PickupTask`, không triển khai kết quả chi tiết nhiệm vụ–kiện.
- **Cách sửa:** ghi kết quả từng kiện, chỉ đổi trạng thái kiện thực lấy; tổng hợp trạng thái nhiệm vụ và có đường phân công lấy lại phần thiếu mà không lấy trùng kiện đã thành công.
- **Kiểm tra sau sửa:** đơn hai kiện, một thành công/một thất bại; kho chỉ nhận danh sách thực lấy; lấy lại kiện thiếu không thay đổi kết quả kiện đã lấy.
- **Phân loại:** đây là yêu cầu chưa triển khai của mô hình nhiều kiện. Dữ liệu demo một kiện/đơn làm tình huống khó thấy, không chứng minh đáp ứng ngoại lệ này của PDF.

### R09 — P2: Thiếu lịch sử thay đổi trạng thái tổng hợp vận đơn

- **Vị trí:** `dist/core.js:54` (`shipmentStatus`), `:105` (`event`), `:122` (return sớm của nhánh kho); `dist/warehouse/common.js:27` (`recordEvent`).
- **Nguồn:** PDF mục 2, trang PDF 6: hệ thống tổng hợp và ghi mọi thay đổi trạng thái vận đơn vào `TrackingEvent`; Phụ lục A, trang PDF 31 có `eventscope`.
- **Tái hiện:** phân công lấy làm trạng thái tổng hợp đổi `CREATED→IN_PROGRESS`, nhưng chỉ thêm sự kiện cấp kiện `PICKUP_ASSIGNED`; không có sự kiện cấp vận đơn tương ứng. Các event mới cũng không có `eventscope`.
- **Nguyên nhân:** trạng thái vận đơn chỉ được tính lúc đọc; các helper chỉ ghi sự kiện kiện hoặc chuyến, không ghi thay đổi tổng hợp.
- **Cách sửa:** so sánh trạng thái tổng hợp trước/sau mỗi giao dịch và ghi event cấp `SHIPMENT` khi thay đổi; bổ sung cấp sự kiện phù hợp. Dùng đường hoàn tất giao dịch chung cho cả kho và core; thêm ở cuối switch hiện tại sẽ bỏ sót nhánh kho return sớm. Nếu lưu `shipmentstatus`, giá trị phải do hệ thống tổng hợp.
- **Kiểm tra sau sửa:** các mốc phân công, giao một phần, giao đủ, hoàn một phần/hoàn đủ và kết thúc hỗn hợp có lịch sử tổng hợp đúng; không ghi trùng khi aggregate không đổi hoặc giao dịch bị từ chối.

### R10 — P2: Không tạo được yêu cầu hoàn cho Người gửi

- **Vị trí:** `dist/core.js:234` (`createReturn`), `dist/app.js:366`; ràng buộc bàn giao tại `dist/warehouse/handover-actions.js:37`.
- **Nguồn:** PDF mục 3.3.5, trang PDF 13; `Nhiem_vu.md`: `returnrecipienttype` gồm `SHOP/SENDER`.
- **Tái hiện:** tạo yêu cầu với `returnrecipienttype='SENDER'`; kết quả vẫn lưu `SHOP`. Biểu mẫu tạo yêu cầu không có lựa chọn bên nhận.
- **Nguyên nhân:** handler gán cứng `SHOP`. Bước bàn giao bắt loại người nhận trùng yêu cầu nên không thể đổi sang `SENDER` để khắc phục.
- **Cách sửa:** bổ sung lựa chọn Shop/Người gửi khi tạo, kiểm tra và lưu đúng loại cùng dữ liệu liên quan. Giữ ràng buộc bàn giao khớp yêu cầu đã duyệt.
- **Kiểm tra sau sửa:** tạo yêu cầu `SENDER` từ UI→duyệt→vận chuyển→lập/xác nhận phiếu `SENDER`; đồng thời giữ luồng `SHOP`. Test UI hiện tự gán loại vào request nên chưa chứng minh đầu luồng tạo yêu cầu.

### R11 — P3: Thiếu thời điểm bàn giao lấy hàng theo mô hình dữ liệu

- **Vị trí:** `dist/core.js:189` (`pickupHandover`); chi tiết nhiệm vụ trong `dist/app.js:181`.
- **Nguồn:** Phụ lục A, `PickupTask.handoverat`, trang PDF 29.
- **Tái hiện:** lấy thành công rồi bàn giao: `handoverstatus='HANDED_OVER'` nhưng `handoverat` không có.
- **Nguyên nhân:** handler chỉ đổi trạng thái, không ghi trường thời điểm đã thiết kế. Audit chung có thời gian thao tác nhưng không thay thế trường trao đổi nghiệp vụ này.
- **Cách sửa:** ghi `handoverat` khi bàn giao thành công, hiển thị tại chi tiết và giữ nguyên khi kho chuyển sang `CONFIRMED`.
- **Kiểm tra sau sửa:** có thời điểm tại lần bàn giao; không thay đổi khi kho xác nhận; bàn giao lặp bị từ chối.

## Bằng chứng kiểm tra

Toàn bộ 11 tệp kiểm thử hiện nằm trong `tests/`. Có thể chạy chung bằng `node --test tests/*.mjs`: 49 mục đạt, gồm 48 mục của 10 tệp bên dưới và một mục cho tệp hồi quy R01–R11. Các log lịch sử vẫn giữ kết quả và đường dẫn tại thời điểm ghi nhận.

Chạy tại `Code/fami-ship`:

```powershell
node --test tests/tests.mjs tests/dashboard-tests.mjs tests/receiving-tests.mjs tests/transport-tests.mjs tests/warehouse-tests.mjs tests/warehouse-integration-tests.mjs tests/warehouse-ui-tests.mjs
node --test tests/shipment-fixes-tests.mjs tests/receipt-review-fixes-tests.mjs tests/review-ui-fixes-tests.mjs
node tests/kiem-tra-doc-lap-repro.mjs
```

- Hai nhóm test đầu: **48 kiểm thử đạt trong 10 tệp, 0 thất bại, 0 bỏ qua**, gồm 7 tệp cũ và 41 tình huống mới. Khi chạy riêng, bảy tệp cũ được Node đếm thành bảy test tệp; bên trong còn nhiều assertion nghiệp vụ. Kết quả lần chạy toàn bộ test được lưu tại `docs/superpowers/plans/verification-output.txt`.
- Lệnh cuối: **kiểm thử hồi quy hành vi đúng R01–R11 đạt**; R04 có ba biến thể độc lập. Tệp trước đây dùng để chứng minh lỗi đã được chuyển sang assertion kỳ vọng đúng. Exit 0 hiện nghĩa là các điều kiện hồi quy đã đạt, không còn nghĩa là tái hiện lỗi thành công.
- Script chỉ thay đổi seed trong bộ nhớ; không sửa mã nghiệp vụ, không ghi dữ liệu trình duyệt. Kiểm tra UI chạy chính hàm dựng HTML của `app.js` bằng Node VM.
- Kết quả bộ hồi quy R01–R11 được lưu tại `docs/superpowers/plans/regression-output.txt`.
- Các worker đã ghi nhận test đỏ trước khi sửa và test xanh sau sửa trong `fix-core-report.md`, `fix-ui-report.md`, `fix-receiving-report.md`. Các test submit mới chạy callback thật của ứng dụng, không chỉ dò tên trường trong HTML.

Các tình huống quan trọng có bằng chứng đạt trong kiểm thử hiện tại:

| Nhóm quy tắc | Tình huống đã có kiểm chứng |
|---|---|
| Nguồn/đối chiếu nhận kho | XOR nguồn; bàn giao trước nhận; mã lạ không tạo Parcel; nhận lặp bị từ chối; nhận muộn giữ lịch sử thiếu |
| Phân loại | Tra kho giao theo vùng; tuyến hoạt động; chọn đường theo thời gian; chặn kiện chưa thực nhận/sự cố |
| Lập/gán chuyến | Kiểm khối lượng/thể tích thực đo; lịch xe; gán trùng; xe còn chạy; danh sách sẵn sàng khóa thêm |
| Xuất/nhận | Xếp đủ trước xuất; chuyến đến chưa thay nhận từng kiện; chưa nhận ở kho đích thì chưa chờ giao |
| Hoàn/bàn giao | Hoàn nhiều chặng ở cấp handler; chỉ CONFIRMED mới hoàn tất; từ chối bàn giao giữ chờ; hủy trước xuất và phải dỡ/bỏ kiện |
| Vận đơn/lấy | Shop bị giới hạn Shop khi sửa/hủy; chặn nhiệm vụ lấy hoạt động trùng; chỉ người được giao ghi kết quả; lấy hàng tách xác nhận nhận kho |
| Giao dịch mô phỏng | `perform()` dùng bản sao; kiểm thử tích hợp kiểm đầu vào không bị sửa khi thành công hoặc bị từ chối |

Những điểm đạt trên áp dụng các tình huống đã kiểm tra và được bổ sung bằng hồi quy riêng R01–R11.

## Kiểm chứng trên trình duyệt sau sửa

Đã thao tác trực tiếp bằng CUA trên Microsoft Edge ngày 14/12/2026, dùng origin kiểm thử riêng `http://localhost:4174`, không dùng dữ liệu của origin chạy thường `4173`. Dữ liệu giả định được chuẩn bị qua các handler `perform()`; có thêm kiện thứ hai và tài khoản kho Đà Nẵng phục vụ kiểm thử. Trang chuẩn bị dữ liệu tạm được xóa sau khi kiểm tra.

| Vai trò/luồng | Thao tác thực đã quan sát | Kết quả |
|---|---|---|
| Shop sửa địa chỉ | Mở Sửa, đổi HCM/Q1 thành HN/BD và địa chỉ Ba Đình, lưu, mở lại | Địa chỉ mới và mã HN/BD được giữ |
| Nhân viên lấy | Nhiệm vụ hai kiện: chọn một SUCCESS, một FAILED, lưu biểu mẫu | Chỉ kiện thành công hiển thị Đã lấy hàng; kiện thất bại giữ Đã phân công lấy |
| Bàn giao lấy | Bấm bàn giao và xác nhận trên nhiệm vụ có kết quả hỗn hợp | Hiện Đã bàn giao cùng thời điểm; kết quả từng kiện giữ riêng |
| Kho trung chuyển hoàn | Kiện đã thực nhận tại Đà Nẵng có Phân loại / vị trí; nhập DN-HOAN-01 và lưu | Chặng RTDNHN, vị trí mới, thông báo đi HN01; không bị hướng sang giải phóng sai kho |
| Điều phối chuyến tiếp | Giữ dữ liệu sau phân loại, mở chuyến RTDNHN, mở Gán kiện và lưu | Kiện có trong lựa chọn và xuất hiện trong danh sách ASSIGNED; tải 1 kg, thể tích 0.008 m³ |
| Quản lý xử lý phiếu | Mở phiếu PENDING_REVIEW, chọn Chỉ ghi chú, nhập nội dung và lưu | Vẫn Chờ xử lý, còn Kết luận đối chiếu; ghi chú mới có người/thời điểm, mô tả ban đầu không bị ghi đè |

Không suy rộng những thao tác này thành đã chạy tay toàn bộ hành trình hoàn hai chặng từ tạo đơn tới bàn giao SENDER. Phần toàn hành trình được kiểm bằng test tích hợp handler; các đoạn UI quan trọng được kiểm trực tiếp như bảng và bằng test callback submit. Chưa kiểm lại toàn bộ layout/mobile trong lượt sửa này.

## Giới hạn và khoảng trống tài liệu

- Đã kiểm trình duyệt các thao tác ghi bên trên; chưa kiểm chứng toàn bộ layout/thiết bị, hiệu năng lớn, nhiều tab đồng thời hoặc hệ thống tích hợp thật.
- README công bố frontend/localStorage, chưa có Backend/CSDL/API/xác thực và giao dịch máy chủ. Không tính các giới hạn đó thành lỗi mới của bản mô phỏng; cũng không coi đây là bằng chứng đáp ứng các yêu cầu phi chức năng hay kiến trúc vận hành trong thiết kế.
- `NELMS_Dac_ta_he_thong_va_huong_dan_xay_dung_UI.md` được README dẫn chiếu nhưng không có trong workspace; `filemd.md` cũng không có. Phần vận đơn được đối chiếu chủ yếu PDF gốc và quy tắc chung; chưa thể xác nhận khớp tài liệu UI bị thiếu.
- Công thức cước/danh mục dịch vụ được README ghi chưa chốt; PDF mục 3.2.B yêu cầu chốt công thức giả định và ví dụ. Đây là khoảng trống cần nhóm hoàn thiện trong sản phẩm thiết kế, chưa có căn cứ để kiểm đúng/sai một công thức tính phí cụ thể.
- Trường hợp kho hiện tại trùng kho cần đến đang được tài liệu kho ghi là chưa chốt chuyển trạng thái. Không đề xuất tự thêm chuyển đổi ngoài `StatusTransition` để đóng khoảng trống này.

Các phát hiện R01–R11 đã có thay đổi và bằng chứng sau sửa ở đầu báo cáo. Các giới hạn và khoảng trống tài liệu của hệ thống vận hành vẫn giữ rõ, không dùng kết quả frontend để kết luận chúng đã được đáp ứng.
