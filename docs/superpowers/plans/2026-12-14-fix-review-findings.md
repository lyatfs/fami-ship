# Sửa các sai lệch kho và vận đơn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Sửa đủ R01–R11 của `docs/kiem-tra-doc-lap.md`, có kiểm thử hành vi đúng và soát chéo độc lập.

**Architecture:** Giữ frontend mô phỏng và giao dịch bản sao trong `perform()`. Cập nhật handler, biểu mẫu và truy vết ở runtime; không dựng Backend, đổi sơ đồ hoặc tái cấu trúc các lớp không được gọi.

**Tech Stack:** JavaScript ES modules, Node assertions/VM, HTML, localStorage.

**Spec:** `Code/fami-ship/docs/kiem-tra-doc-lap.md`; `D:/StudyMaterials/ArchitectureA&D/Input output.pdf` mục 2, 3.2, 3.3, Phụ lục A; `D:/StudyMaterials/ArchitectureA&D/Yeu_cau_Quy_tac_chung_BTL.md`; `D:/StudyMaterials/ArchitectureA&D/Report/yeucau.tex`, `quytac.tex`, `usecase.tex`, `interface.tex`.

## Global Constraints

- Chỉ dẫn trực tiếp của người dùng được ưu tiên; PDF gốc quyết định nghiệp vụ khi tài liệu khác nhau.
- `WarehouseReceipt` có đúng một nguồn đến (`pickuptaskcode` hoặc `tripcode`); mã lạ không tự tạo `Parcel`.
- Một kiện không thuộc hai chuyến đang hoạt động đồng thời; chỉ chuyển `AT_DESTINATION` sau thực nhận hợp lệ tại kho đích.
- Chỉ `ReturnHandover.CONFIRMED` mới kết thúc hoàn; giữ nguyên các kiểm tra quyền/phạm vi.
- Trạng thái lấy chỉ dùng `ASSIGNED`, `IN_PROGRESS`, `PICKED_UP`, `FAILED`, `CANCELLED`; không tự thêm trạng thái để biểu diễn lấy thiếu.
- Không sửa/xóa công việc có trước, không reset dữ liệu đã lưu, không tự tạo bằng chứng lịch sử cũ.
- Theo yêu cầu trực tiếp, ba worker làm song song trên các tệp được phân quyền riêng; sau đó soát chéo và một lượt review tổng thể. Không tự commit/push.

## Review Focus

- Đơn hai kiện lấy một kiện: chỉ kiện thực lấy đổi trạng thái; lấy lại không gán trùng phần đã lấy.
- Phiếu chưa kết luận đã ghi chú: vẫn có đường xử lý và nằm trong hàng chờ, kể cả dữ liệu cũ có dấu resolved sai.
- Kho/nhân viên bị vô hiệu sau khi mở biểu mẫu: handler vẫn từ chối phân công.
- Aggregate không đổi/nhánh bị từ chối: không tạo sự kiện vận đơn giả hoặc ghi dữ liệu dở dang.
- Hoàn nhiều chặng: UI có thao tác phân loại và lựa chọn gán chuyến tiếp sau thực nhận.

### Task 1: Handler vận đơn, lấy hàng và lịch sử (worker core)

**Files:** Modify `dist/core.js`, `dist/warehouse/common.js`; Create `shipment-fixes-tests.mjs`. Worker chỉ sửa các tệp này.

**Interfaces:** Giữ `perform(current,user,action,payload)`. `editShipment` nhận mã tỉnh/quận người nhận/giao đồng bộ. `pickupResult` nhận `parcels[]` gồm `parcelcode`, `pickupresult`, `note` (có thể dùng tên trường lý do đúng Phụ lục A); vẫn hỗ trợ kết quả toàn nhiệm vụ khi người dùng thật sự chọn tất cả. `createPickup` chỉ lấy các kiện chưa thực lấy, kiểm danh sách nhiệm vụ còn hiệu lực theo từng kiện. Ghi `PickupTaskParcel` theo tên Phụ lục A, `handoverat`, `returnrecipienttype=SHOP/SENDER`; ghi event `PARCEL`/`SHIPMENT` và cấp chuyến phù hợp. UI worker đọc hợp đồng này.

- [x] Viết và chạy test đỏ cho R02/R03/R04/R08/R09/R10/R11: mã 999→1001; mã vùng thay đổi; wrong area/inactive; lấy thiếu/lấy lại; event aggregate trên core và nhánh kho; SENDER; handoverat.
- [x] Sửa tối thiểu handler; giao dịch từ chối không đổi dữ liệu, giữ hỗ trợ seed/phiên cũ không có liên kết chi tiết.
- [x] Chạy test mới và test cũ liên quan; báo cáo cụ thể fixture nào phải cập nhật do đầu vào cũ không hợp lệ, không nới rule để giữ test xanh.
- [x] Gửi tên tệp/phương thức mới, hợp đồng payload và kết quả kiểm thử để worker UI tích hợp.

### Task 2: Giao diện nối đúng nghiệp vụ (worker UI)

**Files:** Modify `dist/app.js`, `warehouse-ui-tests.mjs`; Create `review-ui-fixes-tests.mjs`. Không sửa core/receiving/dashboard.

**Interfaces:** Dùng các action Task 1 giữ nguyên tên. Lấy từng kiện gửi `parcels[]` như hợp đồng Task 1; biểu mẫu cần cho chọn kết quả từng kiện và phản ánh các kết quả đã có, không gửi lại kiện đã thực lấy. Phân công phải lọc vùng/kho/người hoạt động, handler vẫn là thẩm quyền cuối. Quản lý có quyền ghi chú/kết luận sai lệch nhưng không xác nhận thực nhận.

- [x] Viết và chạy test đỏ: R01 thiếu sort/option chặng sau; R03 trường tỉnh/quận; R04 danh sách hợp lệ; R05 phiếu còn pending; R06 Manager; R07 hủy PICKUP_ASSIGNED; R08 từng kiện; R10 SENDER; R11 hiển thị thời điểm.
- [x] Sửa các điều kiện nút và biểu mẫu, giữ trạng thái/luồng theo tài liệu; không tạo đường tắt bỏ qua kiểm nhận.
- [x] Kiểm đúng HTML và payload submit nhiều kiện; chạy UI test mới/cũ. Kiểm R01 sau phân loại kiện xuất hiện trong selector chuyến tiếp.
- [x] Gửi báo cáo để worker core soát chéo UI/handler.

### Task 3: Vòng đời phiếu sai lệch (worker receiving)

**Files:** Modify `dist/warehouse/receiving-actions.js`, `dist/dashboard.js`, `receiving-tests.mjs`; Create `receipt-review-fixes-tests.mjs`. Không sửa app/core/common.

**Interfaces:** `resolveReceipt` giữ action và trường hiện có. Với `PENDING_REVIEW`, không truyền hoặc giữ `reconciliationresult=PENDING_REVIEW` nghĩa là ghi chú; phiếu đã có kết quả xử lý cũng chỉ bổ sung ghi chú, giữ kết luận cũ. Với sai lệch đã phân loại nhưng chưa xử lý (`MISSING`, `EXTRA`, `WRONG_CODE`, `WRONG_FACILITY`, `DAMAGED`), thao tác Ghi kết quả xử lý phải có đường lưu kết quả/resolved để ra khỏi hàng chờ mà không đổi phân loại hoặc Parcel. Quản lý không được xác nhận MATCHED/DAMAGED thay thực nhận. Phiếu pending phải còn trong hàng chờ kể cả có dữ liệu resolved từ lỗi phiên cũ.

- [x] Viết và chạy test đỏ R05: ghi chú trên phiếu pending vẫn pending/chưa resolved, hàng chờ còn; kết luận thật trên cùng mã phiếu; vai trò Manager không nhận thay kho.
- [x] Sửa handler/hàng chờ tối thiểu, bảo toàn lịch sử và nguồn XOR, không chuyển trạng thái kiện chỉ vì ghi chú.
- [x] Chạy test mới và receiving tests; worker receiving soát chéo handler Task 1 sau tích hợp.

### Task 4: Tích hợp, review tổng thể, kiểm chứng và cập nhật báo cáo (agent chính)

**Files:** Modify `docs/kiem-tra-doc-lap-repro.mjs` thành kiểm thử kỳ vọng đúng, `docs/kiem-tra-doc-lap.md`, `README.md`, `docs/warehouse-module.md`; thêm test tích hợp nếu cần. Không sửa tài liệu nghiệp vụ gốc để hợp thức hóa implementation.

- [x] Soát chéo core↔UI↔receiving bằng reviewer khác tác giả; khắc phục mọi lệch yêu cầu quan trọng.
- [x] Chạy toàn bộ test hiện có và mới; mỗi R01–R11 có ít nhất một bằng chứng hồi quy đúng hành vi.
- [x] Kiểm thử luồng nhiều vai trò, lấy thiếu và hoàn hai chặng trên trình duyệt nếu công cụ cho phép, ghi rõ phần chưa kiểm chứng.
- [x] Cập nhật trạng thái từng finding, lệnh kiểm tra và giới hạn frontend trong báo cáo; một subagent khác kiểm tra độc lập bản cuối.
- [x] Chỉ kết luận hoàn thành khi đủ R01–R11 và review không còn điểm bắt buộc sửa.
