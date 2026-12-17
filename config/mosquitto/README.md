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
