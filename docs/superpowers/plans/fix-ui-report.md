# Task 2 — UI nối nghiệp vụ sau review

Skill: `superpowers:executing-plans`, `superpowers:test-driven-development`, `superpowers:verification-before-completion`, `superpowers:requesting-code-review`.

Phạm vi đã sửa: `dist/app.js`; thêm `review-ui-fixes-tests.mjs`. Giữ `warehouse-ui-tests.mjs` hiện có và chạy lại, không cần đổi kỳ vọng cũ. Không sửa core, receiving hoặc dashboard, không commit.

## Hành vi và hợp đồng

- R01: kiện hoàn đã thực nhận tại trung chuyển có nút phân loại; giải phóng chỉ hiện tại kho cần đến. Test dựng modal phân loại, gửi payload qua callback submit thật rồi gọi `perform`; sau phân loại kiện xuất hiện trong selector chuyến tiếp.
- R03: sửa vận đơn có tỉnh/quận nhận; submit gửi đồng bộ `receiverprovincecode`, `receiverdistrictcode`, `deliveryprovincecode`, `deliverydistrictcode`. Handler vẫn kiểm vùng và thời điểm khóa sửa.
- R04: nguồn lấy chỉ gồm kho trong phạm vi, hoạt động và có vùng lấy hiệu lực khớp tỉnh/quận. Nhân viên lấy phải hoạt động, thuộc kho và tỉnh lấy. Đổi vận đơn/kho sẽ cập nhật lựa chọn phụ thuộc. Phân công/đổi giao chỉ hiện Shipper hoạt động, đúng kho và tỉnh giao; đổi kiện cập nhật lựa chọn. Không thay đổi thẩm quyền kiểm tra cuối tại handler.
- R05/R06: phiếu `PENDING_REVIEW` vẫn có nút xử lý dù mang `resolvedat` do lỗi cũ. Manager ghi chú/kết luận sai lệch, không thấy `MATCHED`/`DAMAGED` hoặc nút thực nhận. Chi tiết hiển thị lịch sử ghi chú theo đúng mã phiếu từ TrackingEvent; phiếu mã lạ lấy từ Audit, không tạo Parcel.
- R07: tách sửa/hủy Shop: sửa khi mọi kiện CREATED; hủy khi mọi kiện CREATED/PICKUP_ASSIGNED.
- R08: từng kiện có kết quả và ghi chú riêng; chưa chọn thì bỏ qua, SUCCESS cũ chỉ đọc. Các control `pickupresult:<parcelcode>`, `pickupnote:<parcelcode>` được submit chuyển thành `{pickuptaskcode, parcels:[{parcelcode,pickupresult:'SUCCESS'|'FAILED',note}]}`; không gửi control phụ hoặc SUCCESS cũ. Chi tiết phản ánh kết quả từng kiện; manifest nhận kho chỉ gồm SUCCESS. Dữ liệu cũ không có link dùng kết quả tổng như handler. Selector phân công và nút chi tiết hỗ trợ lấy lại phần thiếu; `createPickup` tự chọn subset theo handler.
- R10: `createReturn` có lựa chọn `returnrecipienttype=SHOP/SENDER`, payload đi nguyên qua submit và handler.
- R11: chi tiết nhiệm vụ hiển thị `handoverat`, không tự dựng thời gian cho bản ghi cũ.

## Kiểm chứng

Đã chạy test đỏ trước sửa: 9/9 nhóm test đầu tiên thất bại đúng các thiếu sót UI. Sau khi bổ sung panel lịch sử ghi chú, test panel cũng đỏ trước sửa. Một fixture R01 được bổ sung `receivedat` vì receipt hợp lệ bắt buộc có thời gian; không nới handler.

`node --check dist/app.js` đạt.

`node --test review-ui-fixes-tests.mjs warehouse-ui-tests.mjs`: 13 kiểm thử đạt (12 case mới + một tệp UI cũ), 0 thất bại.

`node --test tests.mjs dashboard-tests.mjs receiving-tests.mjs transport-tests.mjs warehouse-tests.mjs warehouse-integration-tests.mjs warehouse-ui-tests.mjs shipment-fixes-tests.mjs receipt-review-fixes-tests.mjs review-ui-fixes-tests.mjs`: 42 kiểm thử đạt, 0 thất bại tại thời điểm worker kiểm tra.

Harness VM thực thi callback `document.addEventListener('submit', ...)` của app, đọc control thực sinh từ `modalSpec`, mô phỏng FormData rồi kiểm payload tại biên `perform`. Test tích hợp tiếp tục đưa chính payload đã parse vào `core.perform`: hai kiện SUCCESS/FAILED chỉ đổi kiện thực lấy, phân công lại chỉ chứa kiện thất bại; sửa vùng và tạo SENDER cũng được kiểm qua handler thật. Đây không chỉ là kiểm tên field. Test change thực thi callback change để kiểm kho/nhân viên đổi theo vận đơn.

## Soát chéo và giới hạn

Đã gửi core worker soát độc lập hợp đồng UI/handler. Agent chính phụ trách review tổng thể và kiểm browser thực, chưa lấy VM làm bằng chứng layout hoặc thao tác người dùng trên trình duyệt. Các lớp kiểm tra và quyền nghiệp vụ vẫn do `perform` quyết định; frontend/localStorage không phải Backend vận hành thật.

Ruling: thực thi trong workspace/branch chung do agent chính điều phối, không tự tạo worktree/branch hoặc ledger riêng và không commit theo ownership Task 2. Report này là hồ sơ của worker; agent chính giữ ledger tổng.
