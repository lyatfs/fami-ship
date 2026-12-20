# Thử nghiệm TFVN ONNX + Gemini cho soạn vận đơn

Đây là benchmark độc lập, không được import bởi server và không bật trên UI. Không tạo vận đơn, không đổi model Gemini, không đổi billing, không tự thử lại khi provider lỗi. Tất cả lượt Gemini đi qua quota guard chung trong PostgreSQL; dừng nếu quota khóa. Mỗi lượt bắt đầu cách nhau ít nhất 7 giây.

## Chạy lại

Chạy lệnh từ thư mục `backend` với Node và Python/uv đã cài; `.env` và PostgreSQL phải sẵn sàng. Không đưa key vào lệnh hoặc commit.

```powershell
uv venv .runtime/tfvn/venv --python 3.12
uv pip install --python .runtime/tfvn/venv/Scripts/python.exe -r scripts/experiments/tfvn/requirements.txt
python scripts/experiments/tfvn/download.py
node scripts/experiments/tfvn/benchmark.mjs
python scripts/experiments/tfvn/summarize.py
```

Benchmark dùng tối đa 46 lượt Gemini thật. Model/venv và dữ liệu kết quả ở `.runtime/tfvn/`, được Git bỏ qua. Chỉ chạy lại khi muốn tiêu thụ quota cho một lần đo mới; script ghi đè kết quả lần trước.

## Thiết kế so sánh

- 20 câu do người phát triển soạn theo nghiệp vụ thực tế; có câu người dùng báo lỗi (không có điện thoại), còn lại dùng số điện thoại thử nghiệm. Đây không phải bộ dữ liệu sản xuất được lấy mẫu ngẫu nhiên.
- Thêm 3 lượt lặp cho câu dài, lỗi gõ nhãn COD và cách nói giùm tui. Tổng 23 cặp, 46 lượt Gemini.
- Đảo thứ tự baseline/combined theo từng cặp để giảm ảnh hưởng thứ tự gọi.
- Baseline: makeExtractor hiện tại → reader hiện tại → buildDraft hiện tại.
- Combined: TFVN → câu gốc + gợi ý chuẩn hóa → Gemini → cùng reader/buildDraft. Các đoạn trích vẫn phải thuộc câu gốc, mọi kiểm tra tiền/địa chỉ/điện thoại giữ nguyên.
- TFVN nhận câu đã thay mã điện thoại ngẫu nhiên bằng chữ “số điện thoại”. Nó không thấy số điện thoại thật; Gemini vẫn chọn mã tham chiếu từ câu gốc.
- Bỏ gợi ý nếu chuỗi chữ số bị thay đổi hoặc input vượt 190 token nội dung; không cắt âm thầm câu dài. Đây là kiểm tra bổ sung, không thay thế kiểm tra đơn vị hay ngữ nghĩa.
- Cấu hình TFVN: ONNX INT8, CPU, 2 threads, beam 4, alpha 0.6, bộ guard của tác giả. Mã beam/guard được chuyển từ Python evaluator chính thức để không cần PyTorch/Rust; license ở LICENSE-TFVN.
- Revision model cố định: cb736b2dd3a7732efcb27418736cf4b10e52d9b2. Hash/dung lượng từng file ở model/manifest.json.
- Kết quả đúng theo từng trường được khai báo trước trong cases.json; so sánh văn bản không phân biệt dấu/hoa thường/khoảng trắng, số so sánh chính xác. Không đánh giá toàn bộ địa chỉ hay mọi trường không có nhãn chuẩn.
- null trong kỳ vọng nghĩa là không được tự điền trường đó. Trường hợp 1 tỉ 2 kỳ vọng không điền COD vì giới hạn nghiệp vụ hiện tại; không đồng nghĩa đã hiểu đúng đơn vị tỷ.
- Một câu đạt khi tất cả trường được chấm đều đúng và trả DRAFT; lỗi dịch vụ luôn tính không đạt. Có thể kiểm tra raw để phân biệt hiểu ngôn ngữ với giới hạn hậu xử lý.
- Thời gian totalMs bao gồm TFVN (nếu có), Gemini, kiểm tra và truy vấn buildDraft; không gồm 7 giây chờ giữa lượt, thời gian tải mô hình hoặc khởi động worker. Báo riêng loadMs và tfvn.ms. Đây là đo server-side, không gồm UI/mạng trình duyệt.
- Đây là so sánh hai pipeline thực tế. Combined có thêm hướng dẫn và JSON chứa gợi ý, nên không thể quy mọi khác biệt riêng cho mô hình TFVN. Mẫu nhỏ, không có ý nghĩa chứng minh chất lượng cho mọi câu.

## Nguồn

- https://github.com/femboyvn/TFVN-TTS-standardlization
- https://huggingface.co/tfvn/TTS-standardlization
- src/train/eval_int8_test.py và src/train/step_4_eval.py: beam/guard. LICENSE upstream ghi MIT và placeholder tác giả `<your name>`; giữ nguyên bản thông báo.
