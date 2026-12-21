# Bàn giao phần Sáng cho Hiếu và Hùng

**Phiên bản code:** nhánh [`sangggg`](https://github.com/lyatfs/fami-ship/tree/sangggg), commit [`3d81517838a0009d46b68ba503989f1eadec393e`](https://github.com/lyatfs/fami-ship/commit/3d81517838a0009d46b68ba503989f1eadec393e).

**Mức bàn giao:** logic nghiệp vụ, giao diện và harness của bản demo chạy trong trình duyệt đã được kiểm thử. Backend, CSDL và giao tiếp thực giữa các module chưa hoàn thành. Tài liệu mô tả đúng code ở commit trên; những yêu cầu cho backend được ghi rõ là việc còn thiếu. Không coi sơ đồ thiết kế hoặc bản nháp SQL là bằng chứng hệ thống đã có server/CSDL.

## 1. Phần Sáng đã có trong dự án

| Thành phần | Tệp bàn giao | Nội dung |
| --- | --- | --- |
| Giao/COD/giao lại | [sang-delivery.js](../dist/sang-delivery.js) | Điều kiện phân công, Shipper theo tỉnh/kho và tải việc; tạo/thu hồi/đổi nhiệm vụ; bàn giao trước khi giao; từng lần giao; thu tiền; giới hạn giao lại; outbox hoàn tất giao. |
| Hoàn/sự cố | [sang-returns-incidents.js](../dist/sang-returns-incidents.js) | Tạo/duyệt/từ chối/hủy hoàn; nhận mốc vận chuyển và bàn giao hoàn; phân công, giải quyết, đóng sự cố; Quản lý xác nhận LOST. |
| Trạng thái | [sang-status.js](../dist/sang-status.js) | Các chuyển trạng thái kiện trong phạm vi giao/hoàn và xác nhận thất lạc. |
| Điểm gọi chung | [core.js](../dist/core.js) | `perform(current,user,action,payload)` clone state, gọi module, ghi audit, trả `{state,message,go}`; lỗi không thay đổi state đầu vào. Nhận lại kiện qua tiếp nhận kho cũng ghi người/thời điểm lên nhiệm vụ giao. |
| Frontend chung | [app.js](../dist/app.js) | Các biểu mẫu và nút giao/hoàn/sự cố; bàn giao kho; thời điểm thu; hủy phân công/hoàn; xác nhận mất kiện; xử lý lỗi lưu và tra cứu. |
| Seed | [data.js](../dist/data.js) | 33 vận đơn, 34 kiện, 20 nhiệm vụ giao; có biên nhận kho đích. |
| DDL dự thảo | [sang.postgresql.sql](../schema/sang.postgresql.sql) | DeliveryTask, DeliveryAttempt, ReturnRequest, Incident và SangOutbox; PK/FK/check/index. Chưa áp dụng vào DB. |
| Test và minh chứng | [tests/README.md](../tests/README.md), [runner](../tests/run.mjs) | Ca test, ánh xạ BR-GH, log kết quả, ảnh mobile. |

Sáng sở hữu **DeliveryTask, DeliveryAttempt, ReturnRequest, Incident**. Parcel, Shipment, User, Facility, TrackingEvent và danh mục trạng thái dùng chung. **ReturnHandover thuộc Hiếu; CODTransaction, thu/nộp tiền, đối soát và xác thực/phân quyền chung thuộc Hùng.** Các thao tác kho trong demo là điểm mô phỏng phần Hiếu.

Gọi qua `core.perform`; không gọi trực tiếp handler có khả năng sửa state khi chưa clone. Cơ chế clone và `localStorage` hiện tại không phải transaction DB và không bảo đảm đồng thời giữa nhiều người dùng.

## 2. Hiếu: dữ liệu và các điểm nối cần ghép

### Dữ liệu đầu vào từ kho/vận tải

Kiện được phân công khi `parcelstatus=AT_DESTINATION`, `currentfacilitycode=finalfacilitycode`, có WarehouseReceipt của kiện tại kho đích với `reconciliationresult=MATCHED`, chưa có nhiệm vụ ASSIGNED/IN_PROGRESS, không bị sự cố chặn và không có yêu cầu hoàn hiệu lực. Code hiện chặn cả yêu cầu `REQUESTED` khi phân công/giao; cần giữ thống nhất khi ghép.

### Các adapter đang gọi được trong demo

Đây là **tên action JavaScript**, chưa phải endpoint HTTP hay sự kiện đã có chữ ký. Trường payload hiện dùng chữ thường theo dữ liệu demo.

| Hiếu cung cấp mốc | Action và payload hiện có | Kết quả phía Sáng |
| --- | --- | --- |
| Kho bàn giao đúng Shipper | `confirmDeliveryHandover`: `deliverytaskcode`, tùy chọn `shipperusercode`; người gọi WAREHOUSE tại kho đích | Task ASSIGNED → IN_PROGRESS; kiện AT_DESTINATION → OUT_FOR_DELIVERY; ghi `handedoverat`, `handedoverbyusercode` và tracking. |
| Kho nhận lại kiện giao thất bại | `receiveFailedDelivery`: `parcelcode`; người gọi WAREHOUSE tại kho đích | Ghi receipt; task FAILED có `returnedtofacilityat`, `returnedtofacilitybyusercode`; kiện DELIVERY_FAILED → AT_DESTINATION. |
| Nhận qua màn hình tiếp nhận chung | `receiptConfirm`: `parcelcode`, `facilitycode`, `reconciliationresult`; hoặc `resolveReceipt`: `warehousereceiptcode`, `resolution` | Khi xác nhận hợp lệ cũng cập nhật thông tin trả kho trên task; sai lệch chưa xử lý không mở lại luồng giao. |
| Chuyến hoàn xuất phát | `departReturn`: `returnrequestcode`; người gọi DISPATCH | Request APPROVED → IN_TRANSIT; kiện RETURN_APPROVED → RETURN_IN_TRANSIT. |
| Kho nhận hàng hoàn | `receiveReturn` hoặc `receiveReturnMilestone`: `returnrequestcode`, tùy chọn `tripcode`; người gọi WAREHOUSE của kho nhận hoàn | Request và kiện → AT_RETURN_FACILITY; tạo receipt. Lưu ý `receiveReturnMilestone` hiện chỉ là alias nhận kho, chưa phải router mọi loại mốc. |
| Bàn giao hàng hoàn | `handoverReturn` hoặc `confirmReturnHandover`: `returnrequestcode`, `handoverstatus=CONFIRMED/REJECTED`, `receivedbyname`; tùy chọn `receivedbyphone`, `handoverproof` | CONFIRMED tạo ReturnHandover và hoàn tất COMPLETED/RETURNED. REJECTED giữ AT_RETURN_FACILITY, lưu lần bàn giao bị từ chối. |

Ví dụ gọi mô phỏng trên state hiện có:

```js
const result = perform(state, warehouseUser, 'confirmDeliveryHandover', {
  deliverytaskcode: 'GH022',
  shipperusercode: 'U007',
  idempotencyKey: 'warehouse-handover-GH022-v1'
});
```

### Dữ liệu Sáng bàn giao lại Hiếu

Sau duyệt hoàn, ReturnRequest có `returnrequestcode`, `shipmentcode`, `parcelcode`, `returnreason`, `returnfacilitycode`, `returnrecipienttype`, `returnaddress`, `returnfee`, `returnfeepayer`, `approvedbyusercode`, `approvedat`, `returnstatus=APPROVED`. Kiện chuyển RETURN_APPROVED và các task ASSIGNED bị hủy. **Chưa có outbox/event riêng gửi yêu cầu hoàn sang dịch vụ Hiếu**; hiện đọc trong state chung.

Hiếu cần liên kết chuyến hoàn bằng `trip.returnrequestcode` hoặc `trip.parcels[].returnrequestcode`. Kiểm tra hủy hoàn dùng liên kết này để phân biệt chuyến hoàn đã DEPARTED/ARRIVED với chuyến chiều đi lịch sử. Phải thống nhất cùng một cách biểu diễn trong backend.

### Hiếu cần bàn giao tiếp

- API hoặc sự kiện của năm mốc thực tế: nhận kho đích, bàn giao cho Shipper, nhận lại giao thất bại, nhận kho hoàn, bàn giao hoàn; kèm mốc xuất phát chuyến hoàn.
- Mã nguồn sự kiện duy nhất, mã kiện/task/request, kho/chuyến, người/thời điểm thực hiện và phiên bản; quy tắc xác thực hệ thống, thứ tự và gửi lại.
- Cách sử dụng ReturnHandover do Hiếu ghi: khi ghép DB chung, tránh để adapter demo tạo thêm một bản ghi trùng.
- Ca tích hợp chuyến hoàn xuất phát đồng thời với yêu cầu hủy; bản demo chưa có khóa DB xử lý tranh chấp này.

## 3. Hùng: hợp đồng DELIVERY_COMPLETED đang được tạo

### Điều kiện và nơi lưu

`appendCompletion()` trong `sang-delivery.js` tạo phần tử trong `state.sangOutbox` khi **mọi kiện của vận đơn đều DELIVERED** và tổng tiền của các lần giao SUCCESS bằng COD phải thu. Có tối đa một phần tử loại DELIVERY_COMPLETED cho một vận đơn trong state đó. Mã sự kiện tạo một lần; gửi lại về sau phải dùng lại mã này.

Outbox hiện có `dispatchStatus=PENDING`. **Chưa có dispatcher, HTTP receiver, inbox, ACK, backoff hoặc dead-letter queue.** Logic Sáng mới không tự tạo CODTransaction; các giao dịch COD đang thấy trong seed là dữ liệu mẫu. Một đơn mới giao xong chưa tự xuất hiện trong màn hình COD của Hùng.

### Tên trường và ý nghĩa

| Trường JSON hiện tại | Ý nghĩa / quy tắc |
| --- | --- |
| `eventId`, `eventType` | ID sự kiện và giá trị cố định `DELIVERY_COMPLETED`. |
| `schemaVersion`, `occurredAt` | Phiên bản 1; thời điểm tạo sự kiện do hệ thống sinh. |
| `shipmentCode` | Vận đơn đã giao đủ kiện. |
| `triggerParcelCode` | Kiện mà kết quả giao cuối làm đủ điều kiện hoàn tất. Không mặc định đây là kiện thu tiền. |
| `codAmountRequired`, `amountCollected` | COD phải thu và tổng thực thu cấp vận đơn, đơn vị đồng. Tổng `collections[].amountCollected` phải khớp `amountCollected`. |
| `collections[]` | Các lần giao SUCCESS có khoản thực thu dương thuộc vận đơn; giữ đầy đủ tham chiếu task/attempt/Shipper, phương thức và thời điểm. |
| `deliveryTaskCode`, `deliveryAttemptCode`, `shipperUserCode`, `collectionMethod`, `collectedAt` ở cấp ngoài | Tham chiếu khoản thu cuối trong `collections`. Nếu không có khoản thu (COD 0), task/attempt/Shipper lấy lần giao cuối; phương thức/thời điểm thu là null. Khi nhiều khoản thu, đây không phải toàn bộ chứng từ. |
| `dispatchStatus` | Trạng thái nội bộ của bản ghi outbox, chưa phải trường nghiệp vụ đã chốt để gửi trên mạng. |

Mỗi phần tử `collections` có: `deliveryTaskCode`, `deliveryAttemptCode`, `shipperUserCode`, `amountCollected`, `collectionMethod`, `collectedAt`.

Ví dụ minh họa **một lần thu** (ID mẫu, không phải kết quả của một giao dịch thật):

```json
{
  "eventId": "8c2b4a60-1aa2-4f22-9a88-998877665544",
  "eventType": "DELIVERY_COMPLETED",
  "schemaVersion": 1,
  "occurredAt": "2026-12-13T15:00:00Z",
  "shipmentCode": "SHP-DEMO-001",
  "triggerParcelCode": "PCL-DEMO-002",
  "codAmountRequired": 120000,
  "amountCollected": 120000,
  "deliveryTaskCode": "TASK-DEMO-001",
  "deliveryAttemptCode": "ATT-DEMO-001",
  "shipperUserCode": "U007",
  "collectionMethod": "CASH",
  "collectedAt": "2026-12-13T14:00:00Z",
  "collections": [
    {
      "deliveryTaskCode": "TASK-DEMO-001",
      "deliveryAttemptCode": "ATT-DEMO-001",
      "shipperUserCode": "U007",
      "amountCollected": 120000,
      "collectionMethod": "CASH",
      "collectedAt": "2026-12-13T14:00:00Z"
    }
  ],
  "dispatchStatus": "PENDING"
}
```

Ví dụ thể hiện tiền được thu ở lần giao của kiện đầu, còn kiện thứ hai kích hoạt hoàn tất. Hùng phải xác minh chuỗi `attempt → task → parcel → shipment`.

### Ánh xạ với bản Hùng gửi

| Bản quy tắc Hùng | Code Sáng hiện tại |
| --- | --- |
| `eventtype`, `eventid` | `eventType`, `eventId` |
| `shipmentcode` | `shipmentCode` |
| `deliverytaskcode`, `deliveryattemptcode`, `shipperusercode` | `deliveryTaskCode`, `deliveryAttemptCode`, `shipperUserCode` |
| `codamount`, `amountcollected` | `codAmountRequired`, `amountCollected` |
| `collectionmethod`, `collectedat` | `collectionMethod`, `collectedAt` |
| Một lần thu trong demo | Code còn hỗ trợ `collections[]` nhiều lần thu; hai bên chưa chốt hợp đồng mạng này. |

Không sử dụng lẫn hai bộ tên trường mà không có bộ chuyển đổi. Phải chốt camelCase/chữ thường và việc có giữ các trường tham chiếu cấp ngoài khi ghép receiver.

### COD thiếu/chưa thu và vận đơn nhiều kiện

| Tình huống | Hành vi code hiện tại |
| --- | --- |
| COD 0, giao đủ | Phát sự kiện với số tiền 0, collections rỗng; Hùng bỏ qua tạo CODTransaction. |
| COD dương, giao đủ và thu đủ | Phát sự kiện tổng số phải thu/thực thu bằng nhau. |
| Kiện cuối hoặc vận đơn một kiện, thu thiếu/chưa thu | Từ chối SUCCESS; không tạo sự kiện hoàn tất. Có thể ghi FAILED với lý do và đúng số đã nhận. |
| FAILED có tiền đã thu một phần | Lưu số tiền vào DeliveryAttempt; không đưa khoản này vào collections của DELIVERY_COMPLETED. Code chặn phân công lại chính kiện đó khi còn lần FAILED có tiền; chưa có lệnh xác nhận đã đối soát để gỡ chặn. |
| Vận đơn nhiều kiện, chưa tới kiện cuối | Code cho lưu SUCCESS từng kiện với khoản thu một phần hoặc 0; kiểm tra đủ tổng COD khi kiện cuối được xác nhận. Test đã kiểm tra hai khoản SUCCESS cộng đủ tổng. |
| Thu âm, thu vượt COD hoặc COD 0 nhưng thu dương | Từ chối ghi kết quả đó. |

**Điểm chưa chốt quan trọng:** hành vi nhiều kiện ở dòng trên rộng hơn giả định “giao cùng lượt, thu một lần” trong file Hùng. Không coi test PASS là phê duyệt chính sách nghiệp vụ. Hai bên cần chọn giữ cơ chế nhiều khoản thu hoặc giới hạn demo một lần thu, rồi đồng bộ code, tài liệu và test. Không có ngoại lệ cho phép hoàn tất cả vận đơn khi tổng COD còn thiếu.

### Chống trùng: đã có và còn thiếu

- Đã có cache lệnh giao ở `state.sangIdempotency` khi payload có `idempotencyKey`/`idempotencykey`: kiểm tra vai trò trước cache, lưu người dùng/action/nội dung; cùng khóa khác người hoặc khác nội dung bị từ chối. UI hiện chưa tự cấp khóa cho mọi thao tác; hoàn/sự cố chưa có cơ chế này.
- Đã kiểm tra gửi lại lệnh giao không tăng số lần giao hoặc outbox, giữ nguyên eventId. Đây là kiểm tra tuần tự trong một tiến trình; chưa kiểm tra hai request thật cùng ghi DB.
- Hùng cần receiver/inbox với khóa eventId và ràng buộc nghiệp vụ theo vận đơn; cùng ID/nội dung trả lại kết quả cũ, khác nội dung đưa vào xung đột. Không tự ghi đè tiền từ sự kiện lặp.
- Với nhiều khoản thu, cần bảng chi tiết nối CODTransaction với các lần giao. `UNIQUE(deliveryattemptcode)` trên một bảng giao dịch đơn giản chưa đủ mô tả quan hệ nhiều lần thu/vận đơn; hai bên phải chốt thiết kế.

## 4. Kết quả kiểm thử bàn giao

Lượt xác nhận cuối: **22:30 ngày 13/12/2026 (giờ Việt Nam)**, timestamp nguồn `2026-12-13T15:30:43.303Z`.

| Bộ | Kết quả | Minh chứng |
| --- | --- | --- |
| Giao/COD | 16/16 ca PASS | [sang-delivery.test.mjs](../tests/sang-delivery.test.mjs) |
| Hoàn/sự cố | 12/12 ca PASS | [sang-returns-incidents.test.mjs](../tests/sang-returns-incidents.test.mjs) |
| Tiếp nhận kho nối luồng giao | 2/2 ca PASS | [sang-integration.test.mjs](../tests/sang-integration.test.mjs) |
| Hồi quy core + dashboard | 2 bộ PASS, mỗi bộ gồm nhiều assertion | [tests.mjs](../tests.mjs), [dashboard-tests.mjs](../dashboard-tests.mjs) |
| Chrome | 17/17 ca PASS | [browser-results.json](../tests/evidence/browser-results.json), [browser-smoke.mjs](../tests/browser-smoke.mjs) |

Tổng Node báo **32 mục**, trong đó có hai bộ hồi quy; không diễn giải thành 32 ca đơn lẻ có quy mô tương đương. Chrome có 17 ca, không phát hiện exception JavaScript chưa xử lý trong lượt này.

Log cố định của lượt bàn giao: [logic](../tests/evidence/2026-12-13T15-30-43-303Z-logic.log), [browser](../tests/evidence/2026-12-13T15-30-43-303Z-browser.log), [summary](../tests/evidence/2026-12-13T15-30-43-303Z-summary.json). Ảnh: [Shipper mobile](../tests/evidence/shipper-mobile.png). Chi tiết các lỗi đã sửa và ánh xạ BR-GH-01…19: [báo cáo harness](../tests/README.md).

Đã sửa các lỗi: tái sử dụng khóa bằng người dùng khác; thời điểm sai định dạng; hủy hoàn nhầm chuyến cũ; thiếu dấu vết nhận lại kiện; tra cứu giữ kết quả cũ; state trong bộ nhớ thay đổi dù lưu localStorage thất bại. Đã bổ sung xác nhận thất lạc đúng vai trò.

**Chưa kiểm thử:** API HTTP, token/xác thực server, migration SQL, transaction/rollback DB thật, nhiều request đồng thời, receiver COD, dispatcher retry/ACK, tích hợp kho/vận tải thật và mọi thiết bị. Không có ảnh UI cho từng assertion nghiệp vụ; ảnh đã lưu chỉ là một màn hình mobile cuối lượt.

## 5. Tài liệu thiết kế kèm theo

Các ảnh dưới đây được sao chép từ thư mục `check/so_do_nguon_Sang`, có bản nguồn `.mmd` đi cùng trong `reference-diagrams`:

- [ERD nhánh](reference-diagrams/11_ERD_nhanh.svg).
- [Activity điều phối và giao](reference-diagrams/06_Activity_dieu_phoi_giao.svg).
- [Activity giao thất bại/giao lại/hoàn](reference-diagrams/07_Activity_giao_that_bai_hoan.svg).
- [Sequence giao thành công và COD](reference-diagrams/08_Sequence_giao_thanh_cong_COD.svg).
- [Sequence giao thất bại/giao lại/hoàn](reference-diagrams/09_Sequence_giao_that_bai_hoan.svg).

Đây là **tài liệu thiết kế tham khảo**, chưa cập nhật toàn bộ theo code và hợp đồng collections. Sequence có DB transaction/EventPublisher là kiến trúc đích chưa triển khai. ERD chưa mô tả đầy đủ outbox/inbox và chi tiết nhiều khoản thu; cần đồng bộ trước khi chốt Chương 6–7.

## 6. Phần còn thiếu và người phối hợp

| Ưu tiên | Việc còn thiếu | Người phối hợp / điều kiện xong |
| --- | --- | --- |
| P0 | Backend, repository, migration, transaction/khóa đồng thời | Sáng + Hồng Anh: hiện chỉ có JS browser và DDL dự thảo. Đối chiếu tên/kiểu bảng dùng chung, cài API thật, kiểm thử DB. |
| P0 | Chính sách COD nhiều kiện, thu một lần/nhiều lần | Sáng + Hùng: chốt collections, field mapping, quan hệ chứng từ và chính sách SUCCESS từng kiện. |
| P0 | Tiền thu trên FAILED và cơ chế gỡ chặn sau đối soát | Sáng + Hùng: xác định giữ/hoàn/nộp/thu bù, chứng từ và lệnh phản hồi; hiện chỉ lưu tiền và chặn giao lại. |
| P0 | Nhận mốc kho/hoàn, gửi yêu cầu hoàn đã duyệt | Sáng + Hiếu: endpoint hoặc message envelope, source ID, chữ ký/quyền, dedup và thứ tự; không tạo trùng ReturnHandover. |
| P0 | Dispatcher và receiver COD | Sáng + Hùng: outbox sau commit DB, inbox, retry/ACK/xung đột; chưa có mã chạy thật. |
| P0 | Xác thực/phân quyền server | Hùng + Sáng: thay tài khoản demo và kiểm tra role/scope trên backend. |
| P1 | Chuẩn hóa schema và thời gian | Cả nhóm: event camelCase so với entity chữ thường; thời gian thu từ datetime-local hiện được giữ theo input, chưa luôn chuẩn hóa UTC; IDs hiện là mã demo, không bảo đảm đa tiến trình. |
| P1 | Hoàn thiện DDL theo DTO thực tế | Sáng + Hồng Anh: bổ sung/đối chiếu metadata hủy/từ chối/đóng hồ sơ, các ràng buộc liên bảng; SQL chưa được áp dụng hay kiểm thử. |
| P1 | Biểu mẫu và chính sách còn đơn giản | Sáng + nhóm: chưa upload bằng chứng thật; lọc vùng hiện chủ yếu theo tỉnh/kho, chưa đủ hiệu lực liên kết/quận; ngưỡng tải chưa chốt; giới hạn 3 lần là cấu hình demo. |
| P1 | Nối helper lựa chọn và kiểm tra lại quyền khi retry | Sáng + Hùng: eligibleShippers/eligibleParcels đã có nhưng UI còn một số lọc riêng; cache chưa phải hệ thống idempotency phía server và cần xét thu hồi quyền/phạm vi. |
| P1 | Dọn logic cũ khi ghép | Sáng: core vẫn còn nhánh giao/hoàn cũ nằm sau dispatch mới; phải chuyển đúng handler mới, không gọi nhầm helper tạo COD cũ khi port backend. |
| P1 | Sơ đồ và minh chứng tích hợp | Sáng + Hiếu + Hùng: cập nhật ERD/sequence với contract đã chốt; chạy E2E thực và bổ sung ảnh theo ca. |

## 7. Cách nhận code và chạy lại

Nhận nguồn tại nhánh `sangggg` của repo `lyatfs/fami-ship`; commit nguồn ở đầu tài liệu. Thực hiện merge/cherry-pick theo quy trình nhóm, đối chiếu các file chung `core.js`, `app.js`, `data.js`; không chép đè các thay đổi riêng của Hiếu/Hùng. Repo trước đó chỉ theo dõi ZIP, nên commit bàn giao thêm cả cây mã nguồn, không chỉ patch vài file Sáng.

Từ thư mục `FAMI-Ship-product`:

```powershell
python -m http.server 4173 --directory dist
# Mở http://localhost:4173
node tests/run.mjs
node tests/run.mjs --browser
```

Demo: `kho.hcm`/`kho.hn`, `dieuphoi`, `shipper.hcm`/`shipper.hn`, `quanly`, `ketoan`; mật khẩu chung `demo123`. Browser test dùng Chrome headless, profile tạm riêng và cổng localhost ngẫu nhiên; có thể đặt CHROME_PATH. Môi trường Codex hiện tại cần chạy browser ngoài sandbox vì renderer crash trong sandbox.

Để nhận seed mới, nên dùng profile trình duyệt riêng; dữ liệu thao tác cũ trong localStorage không tự được thay bằng seed mới. Nếu xóa khóa `nelms-demo-v2`, phải lưu lại dữ liệu cần giữ trước.

Thứ tự ghép đề nghị: chốt schema/event → nối xác thực và dữ liệu chung → nối kho/bàn giao/giao lại → nối hoàn → nối dispatcher/receiver COD → chạy lại harness hiện có và thêm test DB/concurrency/E2E. Nghiệm thu tích hợp chỉ sau khi các mục P0 đã có kết quả thực chạy.
