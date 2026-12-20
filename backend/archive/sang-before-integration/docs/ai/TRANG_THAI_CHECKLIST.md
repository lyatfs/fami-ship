> Cập nhật sau lượt bổ sung mã: log mới nhất đạt **107/107 bài**, gồm tiến trình Node riêng kết thúc/crash. Đã thêm câu không dấu cho nhãn tiền/cân nặng/kích thước/bên trả phí; giữ nguyên tên và địa chỉ. Đã thêm chặn vai trò người gửi rõ ràng, nhiều kiện viết chữ, dấu hiệu nhiều người nhận, mâu thuẫn bên trả phí/kích thước và chỉ dẫn sửa thông tin. Các kiểm tra này bảo thủ, chưa bao phủ mọi cách diễn đạt tiếng Việt.
>
> Quota đã kiểm schema state chặt hơn và trả trạng thái bận khi có lock. Có test giữ trạng thái sau tiến trình thật kết thúc và khóa mồ côi sau crash. Vẫn chỉ hỗ trợ một host/ổ đĩa bền vững. Bộ fake-extractor.js đã có để Hiếu truyền fixture qua createShipmentReader({extract}); fixture phải khớp maskedText, key điện thoại ngẫu nhiên cần được xử lý trong fixture callback riêng của test khi cần.
>
> Những mục dưới đây mô tả lần rà trước; ưu tiên trạng thái cập nhật này. Còn thiếu: server/dependency/auth/API/DB/UI của nhóm, kiểm SDK với mạng Google và khóa mới, xác minh billing, đánh giá Gemini thật trên 60/100 câu, nghiệm thu T01–T24. Mã chưa được commit. Chưa gọi API thật hoặc gửi tài liệu cho người khác.

# Trạng thái checklist AI của Sáng

Đối chiếu mã nguồn và log hiện có; lượt rà này không chạy lại test hoặc gọi Gemini. Log gần nhất: 86/86 đạt bằng phản hồi giả. Mẫu độc lập trước đó: 10/10 đạt, là bộ riêng.

| Hạng mục | Trạng thái thực tế |
|---|---|
| Chạy mã mẫu mục 13 | Đã chạy 10/10 |
| Hợp đồng Sáng–Hiếu và phản hồi mẫu | Đã soạn; chưa xác nhận với Hiếu |
| Schema Zod, prompt, SDK, singleton | Đã viết, kiểm module bằng client giả; chưa kiểm SDK mạng thật |
| Che/khôi phục số điện thoại | Có code/test định dạng; xác định vai trò người nhận còn dựa vào mô hình |
| Chuẩn hóa COD, khai giá, cân nặng, kích thước | Có code và các ca cơ bản; còn thiếu nhiều biến thể tiếng Việt/mâu thuẫn |
| Nối pipeline readShipment | Đã viết; chưa nối API server |
| Quota Google | Có guard trên đĩa, khóa đồng thời, thông báo HTTP; hỗ trợ một host |
| Secret/config | Có .env.example và .gitignore; chưa cấu hình key/model/quota path thật |
| Free Tier/no auto-reload | Chưa xác minh cấu hình tài khoản hiện tại; app không có chức năng mua/nạp |
| Hiển thị lỗi quota/nhập tay | Có hợp đồng phản hồi; chưa tích hợp UI |
| 60 câu phát triển | Đã có dữ liệu và expected; chưa chạy qua Gemini thật |
| Bộ test module/quota | Log 86/86 đạt; timeout và hủy dùng giả lập |
| Bàn giao | Có Markdown Hiếu/Hùng; chưa xác nhận nhận/ghép mã |
| Nghiệm thu toàn hệ thống | Chưa có: Express/auth/DB/UI và T01–T24 |

## Các điểm kỹ thuật còn cần hoàn thiện

- Nhận dạng nguyên văn không đồng nghĩa đúng vai trò: một số điện thoại duy nhất có thể là người gửi. Cần ca kiểm tra tránh gán số đó cho người nhận.
- Chuẩn hóa dựa mẫu chữ có dấu; chưa hỗ trợ đủ các biến thể như thu ho, khong thu ho, khai gia. Test câu không dấu hiện chủ yếu kiểm tên/mô tả.
- Kiểm mâu thuẫn chưa bao phủ hết bên trả phí, kích thước và chỉ dẫn sửa giá/cân nặng. Dấu hiệu nhiều người nhận và số kiện viết bằng chữ vẫn phụ thuộc mô hình.
- Quota status hiện chưa phản ánh lock mồ côi/lỗi tạo file, dù run() chặn các trường hợp này. Cần kiểm schema state chặt hơn và kiểm phân loại với phản hồi SDK thực.
- Quota test tạo guard mới và hai guard trong cùng tiến trình; chưa thực hiện crash/restart tiến trình thật hoặc nhiều process/host.
- Chưa có fake-extractor.js dùng chung để Hiếu dựng API; hiện các hàm giả nằm trong test.
- Chưa có package.json/lockfile backend, server Express, middleware auth/rate limit và route bản nháp. Test chạy trên bản sao src/test/docs trong demo để dùng dependency đã cài.
- Backend mới hiện chưa được Git theo dõi/commit.

## Thứ tự việc tiếp theo

1. Hoàn thiện các ca ngôn ngữ/đúng vai trò/mâu thuẫn còn thiếu và bộ giả lập dùng chung (Sáng).
2. Hiếu ghép server/dependency/auth/API/tra vùng; thống nhất hợp đồng và cấu hình secret/model/quota path.
3. Xác minh Free Tier; thử Gemini thật bằng dữ liệu hư cấu, đánh giá 60 câu phát triển (Sáng).
4. Hùng ghép form và thông báo quota, giữ dữ liệu nhập tay; Hiếu nối API lưu có transaction/idempotency.
5. Chạy T01–T24, bộ 100 câu độc lập của Hồng Anh và đo độ trễ/độ đúng. Chỉ công bố nghiệm thu sau các bước này.