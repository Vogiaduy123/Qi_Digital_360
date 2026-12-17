'use strict';

const MAX_PAYLOAD_BYTES = 4096;

// Lower-cased device keys -> sensor fields (see FIELDS in sensorReadingService). Other keys are ignored.
const ALIASES = {
  temperature: 'temperature',
  temp: 'temperature',
  humidity: 'humidity',
  hum: 'humidity',
  pm25: 'pm25',
  pm2_5: 'pm25',
  co2: 'co2',
  smoke: 'smoke'
};

// Fallback for text that is not valid JSON, e.g. {"Temp":28.0độ C,...}: first number after each "key":
const LOOSE_PAIR = /"([A-Za-z0-9_]+)"\s*:\s*"?\s*(-?\d+(?:\.\d+)?)/g;

function toNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

// Returns { values } or { error: 'size' | 'format' | 'empty' }.
function parsePayload(payload) {
  if (payload.length > MAX_PAYLOAD_BYTES) return { error: 'size' };
  const text = payload.toString('utf8');

  let pairs = null;
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) pairs = Object.entries(body);
  } catch {
    // not JSON: try the loose form below
  }
  if (!pairs) {
    pairs = [...text.matchAll(LOOSE_PAIR)].map((m) => [m[1], m[2]]);
    if (pairs.length === 0) return { error: 'format' };
  }

  const values = {};
  for (const [key, raw] of pairs) {
    const field = ALIASES[key.toLowerCase()];
    if (!field) continue;
    const n = toNumber(raw);
    if (Number.isFinite(n)) values[field] = n;
  }
  if (Object.keys(values).length === 0) return { error: 'empty' };
  return { values };
}

// "topicA=123, site/b=456" -> { map: Map(topic -> sensorId), invalid: [entries that could not be read] }
function parseTopicMap(text) {
  const map = new Map();
  const invalid = [];
  for (const entry of String(text || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const eq = entry.lastIndexOf('=');
    const topic = eq > 0 ? entry.slice(0, eq).trim() : '';
    const idText = eq > 0 ? entry.slice(eq + 1).trim() : '';
    const id = Number(idText);
    if (!topic || /[+#]/.test(topic) || !/^\d+$/.test(idText) || !(id > 0)) {
      invalid.push(entry);
      continue;
    }
    map.set(topic, id);
  }
  return { map, invalid };
}

module.exports = { parsePayload, parseTopicMap, MAX_PAYLOAD_BYTES };
