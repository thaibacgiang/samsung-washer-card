# 🧺 Samsung Washer Card

Custom card cho Home Assistant hiển thị máy giặt Samsung (kết nối qua ESPHome UART): màn hình LCD kiểu thật, núm xoay đúng 14 chương trình, lồng giặt hoạt hình theo từng giai đoạn. Chỉ đọc trạng thái, **không cần thư viện ngoài** (không Lit, không CDN, chỉ CSS/SVG).

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://hacs.xyz)
[![Mời mình ly cà phê](https://img.shields.io/badge/PayPal-Mời_mình_ly_cà_phê-ffb830.svg)](https://www.paypal.com/paypalme/doanlong1412)

## Tính năng

**Màn hình LCD**
- Thời gian còn lại dạng LED 7 đoạn, kèm giờ dự kiến xong ("Xong lúc 16:52"); hẹn giờ hiện "Hẹn giờ".
- Dải **Giặt → Xả → Vắt → Xong**: đoạn đã qua có dấu ✓, đoạn đang chạy nhấp nháy. Các đường nối là vệt màu đầy dần có nốt sáng chạy theo timeline; độ dài mỗi đoạn tự học từ chu trình trước.
- Dòng tóm tắt `chương trình · nhiệt độ · tốc độ vắt`; tên dài tự chạy chữ.
- Hàng icon khóa cửa, khóa trẻ em, ngâm bong bóng, dễ ủi: sáng hoặc mờ theo trạng thái.
- Vệt sáng quét qua màn hình, icon động theo giai đoạn.

**Núm xoay**
- Đúng **14 vị trí** như mặt máy thật, vòng 14 đèn LED quanh núm.
- Núm kim loại có viền khía chống trượt, mặt xước tròn, kim chỉ phát sáng, ánh sáng trên mặt núm đổi theo độ nghiêng thiết bị.
- Đổi chương trình: núm xoay có độ nảy, các đèn LED giữa vị trí cũ và mới **lần lượt lóe lên như quay qua từng nấc** rồi đèn đích sáng hẳn. Khi máy chạy, đèn đích "thở" nhẹ; tạm dừng thì đứng yên.
- Nhận tên chương trình tiếng Việt, tiếng Anh hoặc dạng mã (không phân biệt dấu). Bật máy chưa đọc được thì sáng ở **Giặt hàng ngày**; sensor tạm mất thì giữ nguyên vị trí cuối.

**Lồng giặt hoạt hình**
- Nạp nước: vòi nhỏ giọt, gợn sóng, mực nước dâng.
- Giặt: quần áo (áo thun, quần, khăn tắm) lộn vòng, bọt xà phòng; **ngâm bong bóng** thì bọt dày hơn.
- Xả nước: xoáy nhiều vòng ở đáy, mực nước rút.
- Xả: nước trong, giọt nước, tia sáng.
- Vắt: giọt nước văng ly tâm, tốc độ theo rpm thật; vắt cuối rung máy.
- Chờ mở khóa: icon khóa đập nhịp, vòng sáng hổ phách.
- Hoàn tất: lấp lánh, hơi ấm bốc lên, **cửa hé ra** khi đã mở khóa.
- Tạm dừng: mọi chuyển động đứng lại, có lớp phủ ⏸. Hẹn giờ: kim đồng hồ quay.

**Khác**
- Màu nền đổi mượt theo giai đoạn.
- Ánh phản chiếu kính nghiêng (`tilt_effect`): theo cảm biến điện thoại (cần mở HA bằng **HTTPS**; iOS hỏi quyền ở lần chạm đầu), theo con trỏ chuột, hoặc kéo ngón tay trên card. Không có tín hiệu thì tự lắc nhẹ.
- Tự tắt mọi hiệu ứng khi thiết bị bật **giảm chuyển động**.
- Bấm / giữ / bấm đúp cho từng vùng, dùng action chuẩn của HA. Có trình chỉnh sửa trực quan.

## Cài đặt

### HACS (khuyên dùng)
1. HACS → ⋮ → **Custom repositories** → dán `https://github.com/doanlong1412/samsung-washer-card`, loại **Dashboard** (Lovelace).
2. Tìm **Samsung Washer Card** → **Download**.
3. Tải lại trình duyệt (Ctrl+F5).

### Thủ công
1. Chép `samsung-washer-card.js` vào `/config/www/community/samsung-washer-card/`.
2. **Settings → Dashboards → ⋮ → Resources → Add**: `/local/community/samsung-washer-card/samsung-washer-card.js?v=1` (loại *JavaScript module*).
3. Mỗi lần cập nhật, tăng số `?v=` để trình duyệt nạp bản mới.

Ảnh nền `room.webp` và ảnh kính cửa `drum.webp` (tùy chọn) đặt cùng thư mục; thiếu thì card tự vẽ bằng CSS.

## Cấu hình

Xem đầy đủ trong [`samsung-washer-example.yaml`](samsung-washer-example.yaml).

```yaml
type: custom:samsung-washer-card
name: Máy giặt
cycle_status: sensor.may_giat_samsung_trang_thai_giat
remaining_time: sensor.may_giat_samsung_thoi_gian_con_lai
program_indicator: sensor.may_giat_samsung_chuong_trinh
phase: sensor.may_giat_samsung_giai_doan
door_lock_indicator: binary_sensor.may_giat_samsung_khoa_cua
```

| Tùy chọn | Mô tả |
|---|---|
| `cycle_status` | **Bắt buộc.** Trạng thái chu trình |
| `remaining_time` / `displayed_time` | **Bắt buộc một trong hai.** Số phút còn lại, hoặc chuỗi hiển thị `0:29` (`3h` = hẹn giờ) |
| `program_indicator` | Chương trình đang chọn (điều khiển núm xoay) |
| `phase` | Giai đoạn: Nạp nước, Đang giặt, Xả nước, Đang xả, Vắt giữa chu trình, Vắt cuối, Đảo cuối, Chờ mở khóa cửa |
| `motor_speed` | Tốc độ động cơ; rpm thật điều khiển tốc độ hiệu ứng vắt |
| `rinse_selection`, `spin_selection`, `temperature_selection` | 3 ô tròn: số lần xả, tốc độ vắt, nhiệt độ |
| `door_lock_indicator`, `door_unlock_wait`, `child_lock_entity` | Khóa cửa, chờ mở khóa, khóa trẻ em |
| `bubble_soak`, `easy_iron`, `option_selection` | Ngâm bong bóng, dễ ủi, tùy chọn khác |
| `uart_link_active`, `panel_on` | Kết nối UART, bảng điều khiển bật/tắt |
| `appearance` | `dark` (mặc định) hoặc `auto` theo theme |
| `language` | `auto`, `vi`, `en` |
| `accent_color` | Màu nhấn (RGB) |
| `tilt_effect` | Ánh phản chiếu kính nghiêng (mặc định `true`) |
| `show_controls` | Hiện nút Pause / Stop / Start (mặc định `true`) |
| `motor_ratio`, `motor_max_rpm` | Quy đổi tốc độ động cơ ra tốc độ lồng (mặc định 20.5) |
| `default_total_minutes` | Tổng thời gian dự phòng (mặc định 60) |
| `program_map`, `phase_map`, `status_map` | Đổi nhãn hiển thị |

## 14 chương trình trên núm

Giặt nhanh 15 phút · Giặt hàng ngày · Đồ thể thao · Đồ tối màu · Đồ len · Đồ trẻ em · Chăn, ga · Giặt cô-tông · Giặt cô-tông tiết kiệm · Sợi tổng hợp · Đồ mỏng, nhẹ · Xả + Vắt · Vắt · Làm sạch lồng giặt

Vị trí được đo theo mặt máy Samsung thực tế. Nếu máy của bạn có bố cục khác, mở issue kèm ảnh mặt máy.

## Ghi chú

- Dữ liệu học (tổng thời gian, độ dài từng giai đoạn) lưu trong `localStorage` của trình duyệt, mỗi thiết bị học riêng.
- Rê chuột vào vòng đếm để xem entity và giá trị gốc khi kiểm tra số liệu.
- Card chỉ đọc; mọi nút điều khiển đều dùng action do bạn khai báo.

## Tác giả

Thiết kế bởi **[@doanlong1412](https://github.com/doanlong1412)** 🇻🇳

Nếu card hữu ích, mời mình ly cà phê ☕: <https://www.paypal.com/paypalme/doanlong1412>

## Phiên bản

- **v1.0.0**: bản phát hành đầu tiên.

## Giấy phép

[MIT](LICENSE)
