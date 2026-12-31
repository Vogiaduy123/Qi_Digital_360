# Mosquitto cho số liệu IoT

| Cổng | Dành cho | Đăng nhập |
|---|---|---|
| `1883` (mọi giao diện mạng, tường lửa chỉ mở cho `192.168.137.0/24`) | Bộ chuyển IoT (ZLAN5143) | Không cần mật khẩu. ACL chỉ cho user `mqttname` dùng topic `mqttsub` |
| `1884` (chỉ `127.0.0.1`) | Backend | `backend` + mật khẩu, ACL chỉ được đọc `mqttsub` |

Cổng 1883 không kiểm mật khẩu vì firmware V1.600 của ZLAN đăng nhập bằng mật khẩu trống, mà file mật khẩu của Mosquitto không lưu được mật khẩu trống. Khi đặt được mật khẩu cho ZLAN (cần VirCom bản mới), hãy chuyển cổng 1883 sang `allow_anonymous false` kèm `password_file`.

## Cài đặt

1. Cài phần mềm: `winget install -e --id EclipseFoundation.Mosquitto`
2. Tạo tài khoản cho backend:
   ```powershell
   & "C:\Program Files\mosquitto\mosquitto_passwd.exe" -c -b C:\ProgramData\mosquitto\passwords.txt backend <mật-khẩu>
   ```
   Ghi mật khẩu đó vào `.env`:
   - `MQTT_URL=mqtt://127.0.0.1:1884`
   - `MQTT_USERNAME=backend`
   - `MQTT_PASSWORD=<mật-khẩu>`
3. Mở PowerShell bằng **Run as administrator** rồi chạy:
   ```powershell
   powershell -ExecutionPolicy Bypass -File config\mosquitto\install.ps1
   ```
4. Ghép topic với sensor trong `.env`: `MQTT_SENSOR_TOPICS=mqttsub=<sensorId>`. Lấy `sensorId` từ `/api/sensors`.

## Thêm thiết bị hoặc topic

- Thêm dòng `topic readwrite <topic>` dưới `user mqttname` trong `acl-devices.txt`.
- Thêm dòng `topic read <topic>` trong `acl-backend.txt`.
- Thêm `<topic>=<sensorId>` vào `MQTT_SENSOR_TOPICS`.
- Chạy lại `install.ps1`.

## Đưa số liệu lên bản online (Render) qua HiveMQ Cloud

ZLAN không có TLS và không đặt được mật khẩu, nên nó vẫn gửi vào Mosquitto trong mạng nội bộ. Mosquitto **bridge** (chuyển tiếp) topic `mqttsub` lên HiveMQ Cloud qua TLS dưới tên `qi/<site>/mqttsub`, và server trên Render đăng ký nhận topic đó.

```
ZLAN ──LAN──> Mosquitto (máy này) ──TLS 8883──> HiveMQ Cloud ──TLS 8883──> Render
```

### 1. Tạo broker trên HiveMQ Cloud

1. Đăng ký tại <https://console.hivemq.cloud>, tạo cluster gói **Serverless (Free)**.
2. Ghi lại **Cluster URL**, dạng `xxxxxxxx.s1.eu.hivemq.cloud`.
3. Vào **Access Management**, tạo 2 tài khoản; mật khẩu **không có dấu cách**:
   - `qi-edge` (quyền Publish): dùng cho Mosquitto trên máy này.
   - `qi-render` (quyền Subscribe): dùng cho Render.

### 2. Bật bridge trên máy này

Mở PowerShell bằng **Run as administrator**, `cd` vào thư mục dự án rồi chạy:

```powershell
powershell -ExecutionPolicy Bypass -File config\mosquitto\install-bridge.ps1 -BrokerHost xxxxxxxx.s1.eu.hivemq.cloud -Username qi-edge
```

- Script hỏi mật khẩu của `qi-edge` (gõ không hiện chữ).
- Mật khẩu chỉ được lưu trong `C:\ProgramData\mosquitto\conf.d\bridge-hivemq.conf`; file này chỉ SYSTEM và Administrators đọc được.
- Khi có nhiều site: thêm `-Site tên-site` (mặc định `site1`).
- Kết quả đúng: cuối log có dòng `Received CONNACK on connection local.qi-edge-site1`. Lần kết nối đầu có thể bị ngắt một lần rồi tự kết nối lại.
- Muốn tắt bridge: xóa `bridge-hivemq.conf` rồi `Restart-Service mosquitto`.

### 3. Khai báo trên Render

Render → service → **Environment**, thêm:

| Biến | Giá trị |
|---|---|
| `MQTT_URL` | `mqtts://xxxxxxxx.s1.eu.hivemq.cloud:8883` |
| `MQTT_USERNAME` | `qi-render` |
| `MQTT_PASSWORD` | mật khẩu của `qi-render` |
| `MQTT_SENSOR_TOPICS` | `qi/site1/mqttsub=<id cảm biến nhiệt>:temperature+humidity,qi/site1/mqttsub=<id đầu báo khói>:smoke` |

Lưu lại để Render deploy lại. Log của Render phải có dòng `📡 [MQTT] Connected to mqtts://…, subscribing qi/site1/mqttsub`.

### 4. Tránh ghi trùng

Khi Render đã nhận số liệu, thêm `SENSOR_STORE_READINGS=false` vào `.env` trên máy này. Server ở máy vẫn hiển thị real time nhưng không ghi Supabase và không tạo thông báo nữa; việc đó do Render làm.

Lưu ý: gói Free của Render tắt service sau 15 phút không có ai truy cập. Lúc đó Render không nhận MQTT, nên Supabase không được cập nhật cho tới khi có người mở trang.
