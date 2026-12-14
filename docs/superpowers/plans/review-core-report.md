# Soát chéo Task 1 — core/common

Reviewer: worker receiving, độc lập với tác giả Task 1. Phạm vi chỉ đọc `dist/core.js`, `dist/warehouse/common.js`, `shipment-fixes-tests.mjs` và báo cáo `fix-core-report.md`; không sửa mã/test của tác giả, không spawn/commit. Đối chiếu diff với snapshot `D:/Users/hieudt/Temp/nelms-fixes-baseline-gyd9ctz6`.

**Verdict compliance: PASS cho R02/R03/R04/R08/R09/R10/R11 trong phạm vi Task 1. Verdict quality: PASS; không có finding Critical/Important cần sửa.**

## Đối chiếu nguồn và hành vi

Nguồn gốc đọc trực tiếp từ `D:/Users/hieudt/Temp/nelms-input-review.txt`: mục 2 (dòng 173–198, tổng hợp và lịch sử vận đơn), mục 3.2.1/3.2.3/3.2.4 (269–306; 338–374), mục 3.3.5 (575–585), Phụ lục A PickupTask/PickupTaskParcel (1577–1592), TrackingEvent (1715–1727). Cùng đối chiếu R02/03/04/08/09/10/11 trong `docs/kiem-tra-doc-lap.md` và hợp đồng trong kế hoạch.

| Finding | Kết quả soát |
|---|---|
| R02 | `common.nextCode` đọc hết hậu tố; tách tám chữ số ngày khỏi số thứ tự VD/K, dùng cả dữ liệu ngày trước; giữ kiểm tra va chạm. Dải 999→1000→1001 và mã có khoảng trống được test cho Shipment/Parcel/PickupTask/TrackingEvent. |
| R03 | `editShipment` vẫn kiểm Shop và mọi kiện CREATED; đồng bộ receiver/delivery province/district, từ chối hai bộ mã mâu thuẫn và vùng giao/kho không hoạt động. Không nới quyền sửa sau lấy. |
| R04 | `createPickup` kiểm dữ liệu tại submit: kho tồn tại/ACTIVE/thuộc đúng vùng PICKUP/BOTH ACTIVE; worker PICKUP/ACTIVE/đúng kho và tỉnh; điều phối trong phạm vi kho. Bộ lọc UI không thay thế handler. |
| R08 | Link kết quả theo từng kiện là nguồn của manifest nhận kho. Chỉ SUCCESS đổi Parcel. Nhiệm vụ chưa đủ kết quả giữ IN_PROGRESS và chặn gán trùng; đã kết luận hỗn hợp có PICKED_UP để bàn giao phần thành công. Phần FAILED cho lấy lại riêng, không đổi kết quả nhiệm vụ trước hoặc lấy trùng SUCCESS. Dữ liệu không links chỉ tạo links khi thật sự ghi kết quả; không suy diễn sửa lịch sử khi load. |
| R09 | `finishTransaction` dùng cho cả switch core và return sớm nhánh kho. So trạng thái tính từ Parcel trước/sau; chỉ thêm SHIPMENT khi thay đổi. PARCEL/TRIP có scope đúng; TRIP nội bộ không có trạng thái giả/Parcel giả. Nhánh từ chối chỉ ảnh hưởng bản sao và không công bố event. |
| R10 | `createReturn` kiểm và lưu SHOP/SENDER, giữ địa chỉ payload, mặc định SHOP tương thích. Luồng xác nhận bàn giao vẫn nằm trong handler kho; không thêm đường hoàn tất trực tiếp. |
| R11 | `pickupHandover` ghi thời điểm thật và từ chối bàn giao lặp; nhận kho không ghi đè `handoverat`. |

Các thay đổi so snapshot tập trung đúng nhiệm vụ: helper mã dùng chung, helper hoàn tất giao dịch, đồng bộ địa lý và kiểm phạm vi, kết quả từng kiện, loại người nhận hoàn, timestamp. Việc hủy thêm nhiệm vụ IN_PROGRESS là cần thiết khi đã hỗ trợ ghi kết quả nhiều lần mà chưa lấy kiện nào. Không thấy refactor ngoài phạm vi hoặc sửa quy tắc nguồn để hợp thức hóa implementation.

## Bằng chứng độc lập

Đã đọc đầy đủ 14 test mới và báo cáo tác giả (14 test mới + 5 tệp suite cũ xanh). Không chạy lại nguyên suite y hệt theo phân công của root. Chạy probe mới bằng Node qua stdin, exit **0**, kiểm thêm:

1. Đơn hai kiện: nhiệm vụ đầu SUCCESS/FAILED, tạo lấy lại FAILED trước khi bàn giao nhiệm vụ đầu; quét kiện FAILED vào nhiệm vụ đầu với MATCHED bị ghi EXTRA và không chuyển Parcel.
2. Kho nhận kiện SUCCESS duy nhất thì nhiệm vụ đầu CONFIRMED; nhiệm vụ lấy lại vẫn PENDING, độc lập.
3. Payload lấy lại gồm một dòng hợp lệ rồi một mã lạ bị từ chối nguyên giao dịch; so deepEqual trạng thái.
4. Lấy lại phần thiếu không thêm SHIPMENT event khi aggregate vẫn IN_PROGRESS; kết quả FAILED của link nhiệm vụ cũ giữ nguyên.
5. Sửa chỉ với bộ mã delivery vẫn đồng bộ sang receiver; hai bộ mã mâu thuẫn bị từ chối, trạng thái trước/sau deepEqual.

Không sửa dữ liệu trình duyệt hoặc tệp nghiệp vụ. Không phát hiện lỗi bắt buộc sửa từ các probe.

## Giới hạn kết luận

Đây là soát runtime/frontend và kiểm thử trong bộ nhớ. Không khẳng định Backend/CSDL hoặc toàn bộ nghiệp vụ ngoài các finding đã phân công đạt yêu cầu. UI và thao tác trình duyệt do root/worker UI kiểm riêng. Cách tổng hợp nhiệm vụ hỗn hợp PICKED_UP đã được tác giả công bố, phù hợp danh mục trạng thái có sẵn và manifest chỉ SUCCESS; không tự thêm trạng thái PARTIAL.
