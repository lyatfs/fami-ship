# Task 3 — Vòng đời phiếu sai lệch

Phạm vi: `dist/warehouse/receiving-actions.js`, `dist/dashboard.js`, `receiving-tests.mjs`, `receipt-review-fixes-tests.mjs`. Không sửa app/core/common; không commit.

Nguồn đối chiếu: PDF gốc mục 3.3.1 và Phụ lục A (`D:/Users/hieudt/Temp/nelms-input-review.txt` dòng 530–545, 1638–1653); BR-KH-03/04/13 trong `Report/quytac.tex`; FR-KH-05 trong `Report/yeucau.tex`; ngoại lệ “Chưa kết luận được” trong `Report/usecase.tex`; R05/R06 của `docs/kiem-tra-doc-lap.md`.

## Thay đổi và quyết định

- Phiếu `PENDING_REVIEW` không có `reconciliationresult`, hoặc giữ `PENDING_REVIEW`, chỉ ghi chú: thêm `RECEIPT_REVIEW_NOTED` vào lịch sử/audit, không sửa Parcel, nguồn phiếu, mô tả sai lệch gốc, `resolution`, `resolvedbyusercode`, `resolvedat`.
- Kết luận rời `PENDING_REVIEW`, hoặc ghi kết quả xử lý lần đầu cho phiếu sai lệch đã phân loại, cập nhật thông tin kết luận và thêm `RECEIPT_REVIEW_RESOLVED`. Kết luận vẫn trên dòng phiếu gốc. Manager được ghi chú/kết luận sai lệch được phép; MATCHED/DAMAGED vẫn cần nhân viên kho kiểm nhận thực tế. Ghi kết quả xử lý cho phiếu DAMAGED đã được kho kiểm nhận không phải thao tác nhận kho mới.
- Ghi chú sau khi kết luận giữ nguyên nội dung, người và thời điểm kết luận trước. Nội dung ghi chú nằm trong lịch sử, không ghi đè mô tả/kết luận cũ. Đã báo worker UI để nối phần hiển thị này.
- Trạng thái `PENDING_REVIEW` là căn cứ của hàng đợi, kể cả dữ liệu cũ có `resolution`/`resolvedat` do lỗi ghi chú. Chỉ đọc, không sửa/xóa lịch sử cũ.
- Phiếu sai lệch chưa xử lý, kể cả pending trước thực nhận hoặc mã chưa xác định, được đưa vào hàng đợi theo kho tiếp nhận cho WAREHOUSE/DISPATCH, hoặc MANAGER. Giữ lọc kho, ngày tạo vận đơn, Shop và trạng thái. Mã chưa xác định chưa thể quy về vận đơn nên không xuất hiện khi có bộ lọc vận đơn (ngày/Shop/trạng thái). Root đã đồng ý quyết định này.

## Kiểm thử

Đỏ: `node --test receipt-review-fixes-tests.mjs` ban đầu 8 tình huống, 5 lỗi đúng nguyên nhân: note tạo resolved, giữ pending vẫn tạo resolved, queue bỏ legacy pending, audit mã lạ sai loại, note sau kết luận ghi đè kết luận.

Xanh: `node --test receipt-review-fixes-tests.mjs receiving-tests.mjs dashboard-tests.mjs` cuối cùng **11/11 test đạt, 0 lỗi** (9 tình huống mới và 2 tệp kiểm thử cũ), gồm tình huống phạm vi/bộ lọc dashboard/mã chưa xác định để kiểm chứng phần queue bổ sung. `git diff --check` đạt (có cảnh báo LF/CRLF ở `dist/core.js` thuộc worker khác).

Fixture cũ chỉ thay kỳ vọng audit của thao tác chỉ ghi chú từ `RECEIPT_REVIEW_RESOLVED` thành `RECEIPT_REVIEW_NOTED`; không nới điều kiện nghiệp vụ. Các kiểm tra nguồn XOR, Manager không nhận thay kho, note không đổi Parcel, kết luận cùng dòng, bảo toàn thời điểm kết luận, queue dữ liệu cũ đều được kiểm chứng.

Chưa kiểm trực tiếp trình duyệt trong Task 3. Cần worker UI tích hợp hiển thị ghi chú và root chạy toàn bộ suite sau thay đổi core/UI. Sẵn sàng soát chéo Task 1 khi root giao.

## Final fix wave — I01

Review tổng thể phát hiện hợp đồng ban đầu “không có reconciliationresult nghĩa là ghi chú” quá rộng. Đã đọc `review-all-fixes-report.md` và ruling mới trong `2026-12-14-fix-review-progress.md`; sửa theo ba trường hợp: pending chỉ ghi chú; non-pending chưa xử lý ghi kết quả xử lý lần đầu; đã xử lý chỉ bổ sung ghi chú giữ kết luận cũ. Phiếu MATCHED không sai lệch tiếp tục chỉ ghi chú. Không thêm trường/trạng thái nghiệp vụ.

Root mở rộng ownership wave cho `dist/dashboard.js` và `review-ui-fixes-tests.mjs`. Wave thay đúng `receiving-actions.js`, `dashboard.js`, `receipt-review-fixes-tests.mjs`, `review-ui-fixes-tests.mjs`, cùng báo cáo này. Không sửa app/core/common hoặc `receiving-tests.mjs` trong wave; không commit/spawn.

Handler mới ghi `resolution`/người/thời điểm và RESOLVED cho MISSING/EXTRA/WRONG_CODE/WRONG_FACILITY/DAMAGED trực tiếp từ kiểm đếm. Giữ classification, Parcel, nguồn, thời điểm thực nhận và mô tả sai lệch; không tự đóng/thay đổi Incident. Note sau đó không ghi đè thời điểm/nội dung kết luận. Queue fallback theo facility mở cho mọi sai lệch chưa xử lý; bộ lọc và quyền cũ giữ nguyên, resolved non-pending không quay lại queue.

**Đỏ:** `node --test receipt-review-fixes-tests.mjs review-ui-fixes-tests.mjs` trước sửa wave: **21 pass / 6 fail**. Cả 5 biến thể non-pending và submit UI thật cho MISSING thất bại đúng nguyên nhân; WRONG_CODE còn chứng minh queue bỏ sót mã chưa xác định.

**Xanh:** `node --test receipt-review-fixes-tests.mjs review-ui-fixes-tests.mjs receiving-tests.mjs dashboard-tests.mjs`: **29/29 pass, 0 lỗi**. Bao gồm 5 biến thể tạo phiếu trực tiếp→queued→chốt→ra queue→note giữ timestamp; pending legacy có marker cũ vẫn chỉ note/còn queue; nguồn XOR và Manager không nhận MATCHED/DAMAGED thay kho vẫn xanh. Test UI mới đi createPickup→SUCCESS→handover→closeReceivingSession→modal submit thật chỉ có resolution→perform→resolved/event/ra queue→note giữ kết luận.

Chờ root chạy lại kiểm chứng tích hợp và reviewer cuối soát scoped diff so snapshot `D:/Users/hieudt/Temp/nelms-final-fix-baseline-reh4mrwn`. Không coi kết quả trước wave là bằng chứng hoàn tất I01.
