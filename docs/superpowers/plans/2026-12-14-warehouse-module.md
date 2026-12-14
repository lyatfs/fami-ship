# Hoàn thiện module kho, phân loại và vận tải

> **For agentic workers:** Use superpowers:executing-plans for integration and parallel agents for the independent tasks below.

**Goal:** Hoàn thiện module trên ứng dụng FAMI Ship hiện có theo báo cáo, giữ cấu trúc dữ liệu, vai trò, mã bản ghi và bố cục của repo.

**Architecture:** Giữ `perform()` làm điểm thực thi giao dịch trên bản sao state. Tách các hành vi kho/vận tải thành handler nhỏ sử dụng đúng `receipts`, `tracking`, `returns`, `trips[].parcels`; không chuyển ứng dụng sang mô hình dữ liệu của các control thử nghiệm chưa tích hợp.

**Tech Stack:** JavaScript ES modules, HTML/CSS, localStorage, Node assert.

**Spec:** `Report/yeucau.tex`, `Report/quytac.tex`, `Report/interface.tex`, `Report/erd_bang.tex`, `C:/Users/hieudt/Downloads/main.pdf`, `Input output.pdf` mục 3.3 và Phụ lục A.

## Global Constraints

- Không đổi vai trò, khóa localStorage, đường dẫn trang, cấu trúc dữ liệu hay quy ước mã hiện có.
- Phiếu nhận đúng một nguồn pickup/trip; nhận lại giao thất bại ghi trên nhiệm vụ giao.
- Chỉ kiện thực nhận được cập nhật kho; mã lạ không tạo Parcel.
- Chặn sự cố, kiểm tra thực đo, tải/thể tích, trùng xe và trùng kiện.
- Đến chuyến không tự nhận kiện; hoàn đi qua chuyến và chỉ hoàn tất sau bàn giao xác nhận.
- Giữ nguyên phần chỉnh sửa có trước: README, serve.cmd và các control thử nghiệm trong dist/warehouse.

## Review Focus

- Nhiều kiện trong một nguồn, nhận muộn, mã lạ và kết luận lại cùng phiếu.
- Chuyến ARRIVED còn kiện chưa dỡ; không tái gán sang chuyến khác.
- Thay đổi sự cố, số đo, tuyến và lịch xe sau khi gán, trước xuất phát.
- Hoàn qua kho trung chuyển, giữ kho đích chiều đi, không nhảy thẳng về kho hoàn.
- Phạm vi kho nhận khác kho hiện tại và dữ liệu cũ chưa có trường bổ sung.

## Tasks

### 1. Tiếp nhận và sai lệch — receiving-actions.js / receiving-tests.mjs

- [x] Viết và chạy test tái hiện lỗi đối chiếu, nguồn, nhiều kiện, hư hỏng, nhận lại giao thất bại.
- [x] Implement `performReceiving(state,user,action,p)` trả `{message,go?}` hoặc null.
- [x] Chạy `node receiving-tests.mjs`, đạt toàn bộ; soát độc lập khi tích hợp.

### 2. Chuyến đi và hoàn — transport-actions.js / transport-tests.mjs

- [x] Viết và chạy test lịch, sức chứa, khóa chuyến, phạm vi, trùng kiện, chặng hoàn.
- [x] Implement `performTransport(state,user,action,p)` cùng hợp đồng handler.
- [x] Chạy `node transport-tests.mjs`, đạt toàn bộ.

### 3. Phân loại và tích hợp — common.js, sorting-actions.js, core.js, data.js

- [x] Test ServiceArea duy nhất, đường đi, thực nhận, vị trí lưu, quản lý danh mục.
- [x] Bổ sung dữ liệu danh mục và handler, tích hợp vào perform, bỏ nhánh cũ được thay thế.
- [x] Bàn giao hoàn tách lập phiếu PENDING và xác nhận, giữ action cũ tương thích.
- [x] Chạy `node warehouse-tests.mjs` cùng các bộ test hiện có.

### 4. Giao diện — app.js

- [x] Giữ bố cục; thêm nguồn/manifest, số đo, chốt tiếp nhận, khóa/xếp/dỡ/bỏ/hủy chuyến.
- [x] Phân loại tự tra vùng, kho/tuyến kế tiếp, danh mục kho/vùng/tuyến.
- [x] Hướng dẫn hoàn qua chuyến; kiểm tra desktop/mobile và lỗi JavaScript.

### 5. Kiểm tra độc lập

- [x] Chạy toàn bộ test và kiểm tra cú pháp, đối chiếu BR-KH-01..14.
- [x] Nhờ agent độc lập soát diff và luồng tích hợp; sửa lỗi quan trọng có test tái hiện.
- [x] Ghi hướng dẫn chạy và giới hạn còn lại; không tuyên bố có backend hoặc kiểm chứng chưa chạy.

## Progress / decisions

- Branch `codex/complete-warehouse-module`, checkout hiện tại để giữ phần code chưa commit của người dùng; không tạo worktree vì sẽ bỏ sót phần module chưa được theo dõi.
- Baseline dashboard đạt; core test lỗi ngày cố định đã sửa kỳ vọng theo ngày tạo, sau đó đạt.
- User đã yêu cầu triển khai và phân công song song; thực hiện kế hoạch không chờ duyệt lại.
- Giữ WAREHOUSE/DISPATCH xuất/đến theo code hiện tại; không thêm vai trò mới từ tài liệu.
- Handoverproof tiếp tục tùy chọn theo quy ước code và PDF yêu cầu gốc; không áp giả định bắt buộc ở bản báo cáo cũ.

- Hoàn tất handler, UI và test; toàn bộ 7 file test đạt với `node --test tests.mjs dashboard-tests.mjs receiving-tests.mjs transport-tests.mjs warehouse-tests.mjs warehouse-integration-tests.mjs warehouse-ui-tests.mjs`.
- Soát chéo độc lập và reviewer riêng đã phát hiện/sửa: kiện hư sau xử lý, lịch sử tuyến, sự kiện riêng tư, cân đo/xe, lịch xe thực tế và kết luận phiếu.
- Đối chiếu chi tiết PDF sửa giả định ban đầu: quản lý danh mục thuộc Điều phối, có phạm vi kho; Dijkstra ưu tiên tổng estimatedtraveltime, ít chặng, mã tuyến đầu. Không đổi quyền xuất/đến cũ.
- Trường hợp cùng kho giữ trạng thái, có thông báo chờ thống nhất vì PDF ghi rõ StatusTransition chưa có quy tắc; thêm chuyển mới sẽ vi phạm giới hạn người dùng.
- Chỉ dữ liệu tuyến mẫu thiếu thời gian mới lấy giá trị đổi từ giờ sang phút; không sửa giá trị đã lưu. Không tự tạo số đo thực tế/chứng từ cho dữ liệu cũ.
- Kiểm tra Edge: tiếp nhận, biểu mẫu nguồn/mã/số đo, tồn kho, lưu/mở lại cân đo, chi tiết chuyến. Chưa chạy mobile hoặc toàn bộ luồng qua browser; luồng nhiều chặng và quyền chạy qua test tích hợp.
- README và docs/warehouse-module.md mô tả chạy, kiểm thử, truy vết và giới hạn. Không commit/push các thay đổi lẫn với công việc có trước của người dùng.
