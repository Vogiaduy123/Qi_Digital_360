// One shared instance so HTTP and MQTT readings share the same caches and limits.
const SensorModel = require("../models/sensorModel");
const { broadcastSensors } = require("../controllers/sseController");
const { createNotification } = require("./notificationService");
const { createSensorReadingService } = require("./sensorReadingService");
const liveSensorValues = require("./liveSensorValues");

function envNumber(name, fallback) {
  const raw = process.env[name];
  const n = Number(raw);
  return raw !== undefined && raw !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
}

module.exports = createSensorReadingService({
  getSensors: () => SensorModel.getAll(),
  saveSensor: (sensor) => SensorModel.saveOne(sensor),
  getThresholds: () => SensorModel.getThresholds(),
  broadcast: (list) => broadcastSensors(list),
  live: liveSensorValues,
  notify: (sensor, changes, smokeAlarm) => {
    const name = sensor.name || sensor.id;
    return createNotification(
      "sensor_update",
      smokeAlarm ? `⚠️ Cảnh báo khói: ${name}` : `Cập nhật cảm biến: ${name}`,
      `Cảm biến [${name}] thay đổi: ${changes.join(", ")}`,
      "IoT Gateway"
    );
  },
  notifyCooldownMs: envNumber("SENSOR_NOTIFY_COOLDOWN_MS", 5 * 60 * 1000),
  minWriteIntervalMs: envNumber("SENSOR_MIN_WRITE_INTERVAL_MS", 5000),
  // "false" on a server that only shows readings while another one (e.g. Render) stores them.
  store: String(process.env.SENSOR_STORE_READINGS || "").trim().toLowerCase() !== "false"
});
