# Soát chéo độc lập Task 2 — UI

Reviewer: worker core, không phải tác giả thay đổi UI. Chỉ đọc mã/test và viết báo cáo này; không sửa UI hoặc test của worker UI.

Đã đọc `dist/app.js`, `warehouse-ui-tests.mjs`, `review-ui-fixes-tests.mjs`, `docs/superpowers/plans/fix-ui-report.md`; đối chiếu baseline trước sửa tại `D:/Users/hieudt/Temp/nelms-fixes-baseline-gyd9ctz6/dist/app.js`, hợp đồng handler Task 1, R01/R03/R04/R05/R06/R07/R08/R10/R11, yêu cầu PDF được trích và quy tắc chung.

## Kết quả

Không phát hiện lỗi quan trọng cần sửa trong các thay đổi Task 2 được giao.

| Phạm vi | Đối chiếu hành vi thực |
|---|---|
| R01 | Kiện hoàn thực nhận tại trung chuyển có đường mở `sortParcel`; không bị chuyển thành thao tác giải phóng ở kho hoàn cuối. Selector chuyến tiếp nhận kiện sau khi handler lưu tuyến phân loại; bộ lọc vẫn tránh kiện thuộc chuyến đang giữ ASSIGNED/LOADED. |
| R03 | Modal có mã tỉnh/quận người nhận; callback submit thực sao chép sang mã giao. Test đưa payload của callback vào `perform`, xác nhận dữ liệu giao đổi sang HN/BD. Handler kiểm vùng và chỉ sửa trước lấy. |
| R04 | Kho lấy dựa trên ServiceArea PICKUP/BOTH ACTIVE và kho/phạm vi hiện tại. Người lấy/shipper lọc ACTIVE, đúng kho/tỉnh. Change handler làm mới kho/nhân viên theo vận đơn và shipper theo kiện. `perform` vẫn là kiểm tra cuối khi danh mục thay đổi sau mở modal. |
| R05/R06 | Nút kết luận vẫn hiện cho PENDING_REVIEW dù có dấu resolvedat cũ. Manager có đường ghi chú/kết luận sai lệch nhưng không có MATCHED/DAMAGED hay nút xác nhận thực nhận. Ghi chú hiển thị theo đúng mã phiếu, kể cả phiếu mã lạ dùng Audit. |
| R07 | UI tách quyền sửa CREATED và hủy CREATED/PICKUP_ASSIGNED; sau một kiện PICKED_UP không có nút hủy toàn đơn. Handler có cùng điều kiện. |
| R08 | `pickupResults` lấy chi tiết từ pickupTaskParcels, chỉ fallback tổng cho task không có links. SUCCESS chỉ đọc, trường chưa chọn bị omit. Callback submit tạo đúng `parcels[]` và bỏ control phụ. Nhận kho dùng SUCCESS links. Selector phân công lại dùng subset chưa lấy/không active; test UI→handler xác nhận không gán lại SUCCESS và giữ nguyên link FAILED của nhiệm vụ cũ. |
| R10 | Form có SHOP/SENDER; payload SENDER từ callback submit đi qua handler thật và được lưu. Form bàn giao mặc định theo loại request; handler tiếp tục chặn loại không khớp. |
| R11 | Chi tiết task lấy đúng handoverat và hiển thị bằng helper date; không lấy thời gian audit để giả thời điểm bàn giao cũ. |

## Kiểm thử độc lập

Đã chạy:

```powershell
node --test review-ui-fixes-tests.mjs warehouse-ui-tests.mjs
```

Kết quả đọc trực tiếp: **13/13 đạt, 0 thất bại, exit 0**.

Harness không chỉ tìm tên field: nó chạy callback submit/change của app, parse control sinh từ modal, chặn payload tại biên perform; các case vùng giao, hai kết quả lấy và SENDER tiếp tục dùng payload đó gọi handler thật. Test hai kiện SUCCESS/FAILED rồi retry chứng minh liên kết UI/handler đúng trong phần được sửa.

## Giới hạn của kết luận

- VM không thay thế kiểm tra bố cục, focus/validation native hoặc trải nghiệm trên trình duyệt. Agent chính phụ trách browser, đã báo sửa/lưu/mở lại HN/BD thành công; reviewer không lấy lời báo đó làm minh chứng browser độc lập của mình.
- R01 test UI mới bao phủ đoạn đã thực nhận trung chuyển → submit phân loại → xuất hiện trong selector chuyến tiếp. Toàn hành trình nhận/xuất nhiều chặng có test handler/integration khác; thao tác hai chặng hoàn trên trình duyệt cần agent chính kiểm riêng trước khi kết luận browser đã đạt.
- Không đánh giá frontend/localStorage là cơ chế phân quyền Backend thực tế.
