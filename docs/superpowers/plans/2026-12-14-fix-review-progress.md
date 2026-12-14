# SDD ledger — plan: docs/superpowers/plans/2026-12-14-fix-review-findings.md

Baseline: worktree hiện tại trên `codex/complete-warehouse-module`, HEAD `656f2c31a20f25fded5462ecf6ed1ed9970b96aa`, nhiều thay đổi có trước đã được kiểm tra độc lập. Không reset, không commit gộp công việc có trước.

Ruling: giữ checkout hiện tại trên nhánh tính năng — toàn bộ runtime và test kho đang là thay đổi chưa commit/untracked mà yêu cầu sửa trực tiếp dựa vào — tách worktree từ HEAD sẽ bỏ mất trạng thái cần sửa. Không thao tác nhánh main.

Ruling: thực hiện ba worker song song với quyền sở hữu tệp riêng theo chỉ dẫn trực tiếp — thay quy trình tuần tự mặc định của skill — rủi ro hợp đồng giữa UI/core được kiểm bằng test tích hợp và soát chéo.

Ruling: yêu cầu trực tiếp sửa đủ R01–R11 đã là ủy quyền thực hiện — tiếp tục triển khai sau khi công bố kế hoạch, không thêm vòng duyệt kế hoạch.

## Preflight scan

| Mục | Kiểm tra | Kết quả/quyết định |
|---|---|---|
| Task 1 ↔ 2 | Cùng nghiệp vụ nhưng không cùng file | Payload `parcels[]` được chốt trong plan; worker phải trao đổi nếu thay đổi. |
| Task 1 ↔ 3 | common.recordEvent được consuming bởi receiving | Giữ signature; chỉ worker core sửa common. |
| Task 2 ↔ 3 | UI và queue dựa trạng thái pending | UI và dashboard cùng coi pending là chưa kết luận; test phiên cũ resolved sai. |
| Task 1 | Test/handler | Kiểm đủ R02/03/04/08/09/10/11, không tự thêm trạng thái partial. |
| Task 2 | Test/UI | Sửa đúng file app, test quan hệ nút/form/handler. |
| Task 3 | Test/receipt | Phân biệt ghi chú/kết luận, không mở quyền thực nhận cho Manager. |
| Task 4 ↔ 1/2/3 | Toàn bộ runtime/test | Root chỉ sửa file tích hợp sau khi worker thông báo hoàn thành; review chéo trước kết luận. |

## Kết quả thực hiện

- Task 1: complete (working tree; không commit theo phạm vi giao việc). Tác giả `fix_core`, report `fix-core-report.md`. 14 test mới và 5 tệp test cũ đạt. Reviewer độc lập `fix_receiving`: compliance/quality PASS, `review-core-report.md`.
- Task 2: complete (working tree). Tác giả `fix_ui`, report `fix-ui-report.md`. 12 tình huống UI mới cùng test UI cũ đạt. Reviewer độc lập `fix_core`: compliance/quality PASS, `review-ui-report.md`.
- Task 3: complete (working tree). Tác giả `fix_receiving`, report `fix-receiving-report.md`. 9 tình huống mới và receiving/dashboard cũ đạt. Reviewer mới `review_receipt_fix`: compliance/quality PASS, `review-receiving-report.md`.
- Root đã chạy bản tích hợp: 42/42 test trong 10 tệp, exit 0; bộ hồi quy R01–R11 chuyển sang hành vi đúng và đạt, exit 0.
- Root đã kiểm trực tiếp trên Edge: sửa/lưu/mở lại vùng HN/BD; hai kết quả lấy SUCCESS/FAILED; bàn giao có thời điểm; nhận hoàn trung chuyển→phân loại RTDNHN/vị trí→Điều phối gán vào chuyến; Quản lý ghi chú vẫn pending/còn nút/hiện lịch sử. Fixture dùng cổng 4174 riêng, tệp tạm đã xóa; tab kiểm thử đã đóng.
- Đã cập nhật README, warehouse-module và báo cáo truy vết; giữ mô tả lỗi ban đầu riêng với trạng thái sau sửa.

Ruling: tổng hợp nhiệm vụ lấy hỗn hợp bằng PICKED_UP khi mọi kiện đã có kết quả và có ít nhất một SUCCESS — dùng danh mục trạng thái gốc, manifest chỉ gồm SUCCESS, FAILED được lấy lại riêng — nếu nhóm chọn tên tổng hợp khác cần chốt lại tài liệu trạng thái, không tự thêm PARTIAL.

Trạng thái: Task 4 đang review tổng thể cuối; chưa tuyên bố toàn mục tiêu hoàn tất.

Final review: phát hiện regression của Task3 với phiếu MISSING/EXTRA/... đã phân loại nhưng chưa xử lý: resolveReceipt chỉ thêm NOTED nên không thể rời queue. Root probe độc lập PN021 MISSING: resolvedat=null, queued=true sau nhập kết quả xử lý.

Ruling: thu hẹp quy tắc note-only theo trạng thái/chứng từ đã kết luận — plan cũ đã ghi quá rộng, mâu thuẫn FR-KH-05 — phiếu pending ghi chú không kết luận; phiếu sai lệch đã phân loại nhưng chưa xử lý phải chốt được kết quả; phiếu đã xử lý chỉ bổ sung note và giữ timestamp cũ. Không đổi classification/Parcel hoặc tự đóng incident để cho qua luồng. Nếu quy tắc này sai, hàng chờ/luồng xử lý sai lệch sẽ tiếp tục sai; cần test cả ba trường hợp.

Task 4: final fix wave 1 (I01 được sửa, 0 open). Tác giả `fix_receiving`; scope receiving-actions/dashboard và hai test mới. Đỏ 21 pass/6 fail trước wave; xanh 29/29 với test liên quan. Root chạy lại toàn bộ bản tích hợp **48/48**, exit0 và R01–R11 exit0; log `verification-output.txt`, `regression-output.txt`.

Reviewer tổng thể `review_all_fixes` scoped re-review: I01 ADDRESSED, không có breakage mới trong diff wave. Probe độc lập xác nhận nhận muộn không sửa phiếu MISSING đã resolved; Parcel/Incident/nguồn/aggregate không bị đổi chỉ vì chốt kết quả xử lý.

Task 4: complete (working tree, không commit; review tổng thể sạch sau fix wave). Không có finding Critical/Important chưa xử lý hoặc minor deferred trong phạm vi R01–R11. Tệp fixture browser và server riêng đã được dọn/dừng, công việc có trước được giữ nguyên.

Soát độc lập tài liệu cuối: `fix_ui` PASS trong `final-doc-review.md`, đối chiếu log 48/48, hồi quy R01–R11, verdict I01 và giới hạn Edge. Đã sửa câu dẫn log trước bàn giao.
