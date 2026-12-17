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

const KNOWN_FIELDS = new Set(Object.values(ALIASES));

// Entries are "topic=sensorId" or "topic=sensorId:field+field"; one topic may feed several sensors.
// "mqttsub=1:temperature+humidity, mqttsub=2:smoke"
//   -> { map: Map('mqttsub' -> [{ sensorId: 1, fields: [...] }, { sensorId: 2, fields: ['smoke'] }]), invalid: [] }
// fields null means every field. invalid lists the entries that could not be read.
function parseTopicMap(text) {
  const map = new Map();
  const invalid = [];
  for (const entry of String(text || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const eq = entry.lastIndexOf('=');
    const topic = eq > 0 ? entry.slice(0, eq).trim() : '';
    const target = eq > 0 ? entry.slice(eq + 1).trim() : '';
    const m = /^(\d+)(?::(.*))?$/.exec(target);
    const id = m ? Number(m[1]) : NaN;
    const fields = m && m[2] !== undefined ? m[2].split('+').map((f) => f.trim()) : null;
    const fieldsOk = fields === null || (fields.length > 0 && fields.every((f) => KNOWN_FIELDS.has(f)));
    if (!topic || /[+#]/.test(topic) || !(id > 0) || !fieldsOk) {
      invalid.push(entry);
      continue;
    }
    if (!map.has(topic)) map.set(topic, []);
    map.get(topic).push({ sensorId: id, fields });
  }
  return { map, invalid };
}

// Keeps only the fields a target asked for (all when fields is null).
function pickFields(values, fields) {
  if (!fields) return values;
  const out = {};
  for (const f of fields) if (values[f] !== undefined) out[f] = values[f];
  return out;
}

module.exports = { parsePayload, parseTopicMap, pickFields, MAX_PAYLOAD_BYTES };
