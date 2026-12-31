// Subscribes to the device topics in MQTT_SENSOR_TOPICS and feeds each reading to the shared sensor service.
const os = require("os");
const mqtt = require("mqtt");
const { parsePayload, parseTopicMap, pickFields } = require("./telemetryParser");
const sensorReadings = require("./sensorReadings");

const WARN_INTERVAL_MS = 60000;
const lastWarn = new Map(); // keyed by error kind: a fixed, small set

function warn(kind, message) {
  const now = Date.now();
  if (now - (lastWarn.get(kind) ?? -Infinity) < WARN_INTERVAL_MS) return;
  lastWarn.set(kind, now);
  console.warn(`⚠️ [MQTT] ${message}`);
}

function startMqttIngest() {
  const url = (process.env.MQTT_URL || "").trim();
  const { map: topicTargets, invalid } = parseTopicMap(process.env.MQTT_SENSOR_TOPICS);
  if (invalid.length) console.warn(`⚠️ [MQTT] Ignored MQTT_SENSOR_TOPICS entries: ${invalid.join(", ")}`);
  if (!url || topicTargets.size === 0) {
    console.log("ℹ️  [MQTT] MQTT_URL or MQTT_SENSOR_TOPICS not set: MQTT ingest is off");
    return null;
  }
  const topics = [...topicTargets.keys()];

  const client = mqtt.connect(url, {
    username: process.env.MQTT_USERNAME || undefined,
    password: process.env.MQTT_PASSWORD || undefined,
    // Unique per machine: a cloud broker drops the older of two clients with one id.
    clientId: `qi-backend-${os.hostname()}-${process.pid}`.slice(0, 64),
    reconnectPeriod: 5000
  });

  client.on("connect", () => {
    console.log(`📡 [MQTT] Connected to ${url.replace(/\/\/[^@/]*@/, "//")}, subscribing ${topics.join(", ")}`);
    client.subscribe(topics, { qos: 0 }, (err, granted) => {
      if (err) return warn("subscribe", `Subscribe failed: ${err.message}`);
      const refused = (granted || []).filter((g) => g.qos === 128).map((g) => g.topic);
      if (refused.length) warn("subscribe", `Broker refused: ${refused.join(", ")} (check the ACL)`);
    });
  });
  client.on("error", (err) => warn("connection", `Connection error: ${err.message}`));

  // Readings go one at a time so two messages for one sensor cannot race on the sensor store.
  let chain = Promise.resolve();
  client.on("message", (topic, payload) => {
    const targets = topicTargets.get(topic);
    if (!targets) return;
    const parsed = parsePayload(payload);
    if (parsed.error) {
      warn(parsed.error, `Dropped message on ${topic}: ${parsed.error}`);
      return;
    }
    for (const { sensorId, fields } of targets) {
      const values = pickFields(parsed.values, fields);
      if (Object.keys(values).length === 0) continue;
      chain = chain
        .then(() => sensorReadings.apply(sensorId, values))
        .then((r) => {
          if (r.status === "not_found") warn("not_found", `Sensor ${sensorId} (topic ${topic}) is not in the project`);
        })
        .catch((err) => warn("apply", `Apply failed: ${err.message}`));
    }
  });

  return client;
}

module.exports = { startMqttIngest };
