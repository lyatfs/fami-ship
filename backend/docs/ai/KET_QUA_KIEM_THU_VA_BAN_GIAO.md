> Cập nhật sau lượt bổ sung mã: log mới nhất đạt **107/107 bài**, gồm tiến trình Node riêng kết thúc/crash. Đã thêm câu không dấu cho nhãn tiền/cân nặng/kích thước/bên trả phí; giữ nguyên tên và địa chỉ. Đã thêm chặn vai trò người gửi rõ ràng, nhiều kiện viết chữ, dấu hiệu nhiều người nhận, mâu thuẫn bên trả phí/kích thước và chỉ dẫn sửa thông tin. Các kiểm tra này bảo thủ, chưa bao phủ mọi cách diễn đạt tiếng Việt.
>
> Quota đã kiểm schema state chặt hơn và trả trạng thái bận khi có lock. Có test giữ trạng thái sau tiến trình thật kết thúc và khóa mồ côi sau crash. Vẫn chỉ hỗ trợ một host/ổ đĩa bền vững. Bộ fake-extractor.js đã có để Hiếu truyền fixture qua createShipmentReader({extract}); fixture phải khớp maskedText, key điện thoại ngẫu nhiên cần được xử lý trong fixture callback riêng của test khi cần.
>
> Những mục dưới đây mô tả lần rà trước; ưu tiên trạng thái cập nhật này. Còn thiếu: server/dependency/auth/API/DB/UI của nhóm, kiểm SDK với mạng Google và khóa mới, xác minh billing, đánh giá Gemini thật trên 60/100 câu, nghiệm thu T01–T24. Mã chưa được commit. Chưa gọi API thật hoặc gửi tài liệu cho người khác.

# Kết quả kiểm thử và bàn giao AI

## Kết quả thực chạy

Node.js v24.15.0. 86/86 bài đạt: 60 fixture phát triển cho chuẩn hóa, 12 ca điện thoại/pipeline/kiểm tra độc lập, 8 ca extractor với client giả, 6 ca quota. Log: test/evidence/latest-test.log.

Phụ thuộc dùng đúng bản đã cài trong famiship-ai-demo: @google/genai 3.12.0, awesome-phonenumber 7.8.0, zod 4.6.7. Đã chép src/test/docs vào thư mục validation của demo để dùng dependency hiện có. Không cài dependency vào backend thật của Hiếu và không thay manifest của nhóm.

Sau khi Hiếu cài các dependency và cấu hình backend ESM, chạy từ backend:

```powershell
node --test test/ai-normalize.test.mjs test/ai-extractor.test.mjs test/ai-quota.test.mjs
```

## Bao phủ tài liệu

| Ca thiết kế | Minh chứng |
|---|---|
| T03: cách viết tiền COD | DEV-001–008 |
| T04: COD 0 và không nêu COD | DEV-004–005, DEV-015–016 |
| T05: phân biệt khoản tiền, bên trả phí | DEV-035–039 |
| T06: COD mơ hồ/âm/vượt giới hạn | DEV-009–014, DEV-040–041, DEV-045 |
| T07: đổi cân nặng, thiếu đơn vị | DEV-017–028, DEV-058 |
| T08: kích thước | DEV-029–034, DEV-057 |
| T09: số điện thoại | test phone, two numbers, invalid phone, injected marker |
| T10: không dấu/đảo thứ tự | DEV-043–044; chỉ kiểm trên extraction giả, chưa đo mô hình |
| T11: nhiều kiện/người nhận | DEV-049–050, independent split detection |
| T16: phản hồi AI hỏng/thiếu/timeout | ai-extractor.test.mjs; không phải kiểm HTTP thật |
| Quota | ai-quota.test.mjs: lưu trạng thái qua guard mới, reset, cạnh tranh, state hỏng, lock mồ côi |

## Lỗi đã sửa trong lượt này

- Phát hiện độc lập nhiều kiện có số 10 trở lên, bỏ ranh giới từ không phù hợp chữ tiếng Việt.
- Hai mức khai giá hoặc hai cân nặng: bỏ trống thay vì chọn một giá trị từ mô hình.
- AbortSignal đã hủy trước lời gọi: không gọi client.
- Thêm createGeminiExtractor cho phép thay client/quota guard trong kiểm thử; initializeGeminiExtractor vẫn giữ một instance cho server.

## Bộ 60 câu phát triển

Nguồn: docs/ai/development-cases.json. Mỗi dòng gồm id, text, raw giả và expected (status, fields phải điền, absent phải bỏ trống), reason. Các biến thể số/đơn vị được giữ có chủ đích để kiểm hồi quy. Đây là bộ phát triển ban đầu, không phải 100 câu nghiệm thu độc lập của Hồng Anh, không phải 60 lời gọi Gemini đã đạt.

Khi đo Gemini thật: chỉ gửi text hư cấu, không gửi raw/expected cho mô hình; chấm status, từng trường phải có/phải thiếu và ghi phiên bản model/prompt. Bổ sung câu mới sau mỗi lỗi và giữ bộ nghiệm thu độc lập.

## Bàn giao cho Hiếu

Đọc BAN_GIAO_AI_CHO_HIEU.md. Cần ghép dependency, cấu hình secret/model/quota path, auth và API bản nháp, danh mục vùng, ánh xạ lỗi HTTP, transaction/idempotency của API lưu. Không có API tạo vận đơn trong các module AI.

## Bàn giao cho Hùng

API thành công: data.version=1, data.status, data.fields, data.issues. fields chỉ gồm giá trị có căn cứ. Dữ liệu người gửi, deliveryaddress và mã vùng do backend bổ sung theo thiết kế. Giữ ô người dùng đã sửa trong lúc đợi AI.

API quota: {error:{code,message,retryAt,manualEntryAllowed:true}}. Hiển thị message như văn bản, tạm khóa thao tác AI khi backend báo bị khóa, giữ form nhập tay. Không tự gọi lại, không tạo đơn khi đọc câu, không hiển thị chức năng mua/nạp credits. Với retryAt=null, không tự đoán thời điểm mở lại.

## Chưa hoàn thành nghiệm thu thực

- Chưa gọi Gemini thật: chưa cấu hình khóa mới/model và xác nhận môi trường Free Tier. Test dùng client giả, không xác minh SDK mạng hoặc chất lượng hiểu câu.
- Chưa có server Express/auth/PostgreSQL trong repo này; chưa kiểm HTTP thật, E2E giao diện, lưu đơn hoặc các ca T01–T24 toàn hệ thống.
- Chưa xác nhận trực tiếp với Hiếu/Hùng; đây là gói bàn giao để các thành viên duyệt và ghép.
- Bộ che điện thoại bảo thủ có thể yêu cầu nhập tay đối với chuỗi số dài; dữ liệu tên/địa chỉ vẫn có thể được gửi ra ngoài.
- Quota store hỗ trợ một máy chủ/ổ bền vững, chưa hỗ trợ nhiều host. Cần quy trình xử lý khóa còn lại sau crash.