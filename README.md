# Web kiểm tra trực tuyến

Web kiểm tra trắc nghiệm cho học sinh, chạy trên GitHub Pages, dữ liệu ở Supabase.

- **Học sinh** (`index.html`): nhập mã phòng 6 số → bấm tên mình → làm từng câu, mỗi câu có đồng hồ riêng, hết giờ tự chuyển câu, không quay lại câu trước, mỗi em làm 1 lần, xem điểm ngay khi xong.
- **Giáo viên** (`giao-vien.html`): đăng nhập bằng Gmail, GitHub hoặc email; nạp lớp bằng cách dán từ Excel; tạo đề bằng cách tải tệp Word (in đậm đáp án đúng, câu Đúng – Sai dạng bảng đánh X); tạo phòng thi; theo dõi trực tiếp; thu bài; tải kết quả Excel theo STT; thống kê từng câu.
- Đáp án chỉ nằm trong cơ sở dữ liệu, không gửi xuống máy học sinh. Chấm bài trên máy chủ.

## Cài đặt (một lần)

1. Supabase → **SQL Editor** → dán toàn bộ `supabase/setup.sql` → **Run**.
2. Supabase → **Authentication → URL Configuration**: Site URL = địa chỉ GitHub Pages của web.
3. GitHub → **Settings → Pages** → Deploy from a branch → `main` / root.
4. Mở `giao-vien.html` và đăng kí. **Người đăng kí đầu tiên là quản trị**, duyệt các giáo viên đăng kí sau.

Địa chỉ Supabase và khoá publishable nằm trong `js/config.js`. Không bao giờ đưa khoá `secret` / `service_role` vào đây.
