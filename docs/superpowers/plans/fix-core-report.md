# Task 1 — Handler vận đơn, lấy hàng và lịch sử

Skills áp dụng: `superpowers:executing-plans`, `superpowers:test-driven-development`, `superpowers:verification-before-completion`.

## Phạm vi và nguồn

Chỉ sửa `dist/core.js`, `dist/warehouse/common.js`, thêm `shipment-fixes-tests.mjs` và báo cáo này. Không commit, không sửa dữ liệu đã lưu, không thay đổi nguồn nghiệp vụ. Giữ workspace chung/branch `codex/complete-warehouse-module` theo phân công của agent chính.

Đã đọc Task 1, Global Constraints và Review Focus của kế hoạch; R02/R03/R04/R08/R09/R10/R11 trong `docs/kiem-tra-doc-lap.md`; AGENTS.md; bản quy tắc chung và bản trích UTF-8 của PDF gốc. Nội dung đối chiếu trực tiếp: mục 2 (aggregate trạng thái), 3.2.1 (vùng giao), 3.2.3–3.2.4 (vùng lấy, một nhiệm vụ hiệu lực, kết quả theo kiện), Phụ lục A (PickupTaskParcel, handoverat, eventscope); mục 3.3.5 cho SHOP/SENDER.

## Thay đổi

- R02: dùng chung `nextCode`; đọc hết hậu tố thay vì ba số cuối và tránh mã đã tồn tại. Với `VDyyyyMMdd`/`KyyyyMMdd`, nhận diện riêng ngày rồi đọc toàn bộ số thứ tự; giữ quy ước số thứ tự liên tục qua các ngày của runtime cũ. Không đổi mã lịch sử.
- R03: `editShipment` đồng bộ tỉnh/quận người nhận và giao; vùng phải phục vụ DELIVERY/BOTH, ACTIVE, kho ACTIVE. Từ chối nếu hai bộ mã gửi vào mâu thuẫn; giữ điều kiện mọi kiện CREATED.
- R04: `createPickup` kiểm kho tồn tại, ACTIVE, thuộc vùng lấy PICKUP/BOTH ACTIVE theo tỉnh/quận của vận đơn; nhân viên PICKUP ACTIVE, thuộc đúng kho và tỉnh; điều phối thuộc kho. Handler kiểm dữ liệu hiện tại tại thời điểm submit.
- R08: tạo/lưu `state.pickupTaskParcels` với đúng khóa `pickuptaskcode`, `parcelcode`, `pickupresult`; `note` là thông tin mô phỏng bổ sung. Chỉ SUCCESS đổi Parcel thành PICKED_UP. Kho đã có manifest đọc SUCCESS links; không thay đổi module nhận kho.
- R09: `finishTransaction` dùng chung cả nhánh core và nhánh kho, so aggregate trước/sau giao dịch. Chỉ aggregate đổi mới ghi SHIPMENT; các helper ghi PARCEL hoặc TRIP. TRIP không có parcel/status và giữ sự kiện nội bộ. Không tạo lịch sử tổng hợp cho những thay đổi từ phiên cũ.
- R10: kiểm và lưu SHOP/SENDER từ payload, mặc định SHOP để tương thích.
- R11: `pickupHandover` ghi `handoverat`; kho xác nhận vẫn giữ thời điểm này, bàn giao lặp bị từ chối.

## Hợp đồng API đã gửi worker UI

Giữ `perform(current,user,action,payload)`.

`pickupResult`:

```js
{pickuptaskcode, parcels: [{parcelcode, pickupresult: 'SUCCESS'|'FAILED', note}]}
```

Không gửi lại kiện đã SUCCESS. Có thể bỏ qua kiện chưa chọn: link còn `pickupresult:null`, nhiệm vụ IN_PROGRESS. Không thêm trạng thái nghiệp vụ mới. Khi mọi link đã có kết quả, nhiệm vụ PICKED_UP nếu có ít nhất một SUCCESS, FAILED nếu tất cả FAILED. Kết quả tổng SUCCESS nghĩa là nhiệm vụ có kiện thực lấy; kết quả chi tiết quyết định manifest kho. Chỉ nhiệm vụ PICKED_UP mới được bàn giao. Payload toàn nhiệm vụ `{pickuptaskcode,pickupresult,note}` vẫn được hỗ trợ và áp dụng cho mọi link chưa SUCCESS.

`createPickup`:

```js
{shipmentcode, assignedusercode, sourcefacilitycode, scheduledpickuptime,
 parcelcodes: ['...']} // parcelcodes có thể bỏ qua
```

Nếu bỏ `parcelcodes`, tự chọn các kiện CREATED/PICKUP_ASSIGNED chưa được lấy và không có nhiệm vụ còn hiệu lực. Nếu có danh sách, kiểm đầy đủ mã thuộc vận đơn, không trùng và đủ điều kiện. Một nhiệm vụ ASSIGNED/IN_PROGRESS chặn mọi kiện của chính nhiệm vụ; nhiệm vụ kết thúc có SUCCESS vẫn chặn kiện SUCCESS, kể cả chưa bàn giao. FAILED trong nhiệm vụ đã kết thúc cho phép lấy lại dù phần thành công chưa bàn giao. Không gán lại phần thực lấy. Hủy toàn vận đơn có kiện đã lấy vẫn bị từ chối; hủy trước lấy hủy cả nhiệm vụ ASSIGNED/IN_PROGRESS.

`editShipment`: gửi `receiverprovincecode`, `receiverdistrictcode`, tự đồng bộ `deliveryprovincecode`, `deliverydistrictcode`; cũng nhận chỉ bộ delivery nếu không có bộ receiver. Nếu cùng gửi hai bộ, phải khớp.

`createReturn`: thêm `returnrecipienttype:'SHOP'|'SENDER'`; `returnaddress` giữ như payload hiện có.

## Quyết định

1. Dùng PICKED_UP cho nhiệm vụ đã kết luận có ít nhất một kiện thành công vì cần đường bàn giao phần thực lấy, trong khi danh mục chỉ cho ASSIGNED/IN_PROGRESS/PICKED_UP/FAILED/CANCELLED. Không dùng PARTIAL. Sai nếu UI dựa kết quả tổng để nhận tất cả kiện, nên đã gửi hợp đồng SUCCESS links cho worker UI và receiving.
2. Không yêu cầu ghi chú thất bại mới: PDF định nghĩa PickupTaskParcel chỉ có ba trường liên kết/kết quả; ghi chú tùy chọn được giữ để giải thích tình huống lấy lại, không tự thêm `failurereason` như trường chuẩn của bảng này.
3. Dữ liệu cũ không có links vẫn dùng fallback manifest có sẵn. Chỉ lúc thao tác pickupResult thật mới tạo links cho nhiệm vụ được cập nhật; không tự suy diễn SUCCESS lịch sử cho các nhiệm vụ khác.
4. Thử nghiệm mới mở rộng dùng XE003 để lập chuyến vì XE001 của seed đang có chuyến thực tế chưa đến; fixture dải TrackingEvent riêng dùng TE999/TE1007 vì seed đã có TE2201. Đây là sửa fixture kiểm chứng mới, không nới quy tắc runtime.

## Kiểm chứng

Đã chạy `node --test shipment-fixes-tests.mjs` trước sửa implementation: **0/9 pass, 9 fail**, đúng các finding. Sau sửa: **9/9 pass**. Một test mới ban đầu gọi nhầm action `reconcileReceipt`; đã sửa thành action có thật `closeReceivingSession`, không thêm API cho test.

Bổ sung 5 kiểm chứng: ID PickupTask/TrackingEvent qua 1000 và khoảng trống; nhiệm vụ cũ không links/all-failed retry; giao một phần/giao đủ; hoàn một phần/hoàn đủ/kết thúc hỗn hợp; scope TRIP nội bộ. Tổng **14/14 pass**.

Lệnh cuối trước bàn giao:

```powershell
node --test shipment-fixes-tests.mjs tests.mjs receiving-tests.mjs transport-tests.mjs warehouse-tests.mjs warehouse-integration-tests.mjs
```

Kết quả: **19/19 pass, exit 0** (14 test mới + 5 tệp suite cũ). Không phải chỉnh fixture test cũ. Các test từ chối so sánh deepEqual state trước/sau; kiểm cả nhánh dữ liệu hợp lệ đã xử lý trước rồi gặp mã không hợp lệ trong cùng payload.

Chưa kết luận hoàn tất toàn bộ R01–R11 hay kiểm chứng trình duyệt; phần đó do agent chính tích hợp. Đã yêu cầu worker receiving soát độc lập các handler này; chờ agent chính giao phần soát chéo UI.
