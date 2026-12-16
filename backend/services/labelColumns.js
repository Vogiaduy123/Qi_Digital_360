// Hotspot label tilt columns (label_tilt / label_rotate, degrees; NULL = auto by pitch).

const toLabelNumber = (v) =>
  (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

// Only the fields the client actually sent; null resets to auto.
function labelColumns(src) {
  const out = {};
  if (src && src.labelTilt !== undefined) out.label_tilt = toLabelNumber(src.labelTilt);
  if (src && src.labelRotate !== undefined) out.label_rotate = toLabelNumber(src.labelRotate);
  return out;
}

const MISSING_COLUMN = /label_(tilt|rotate)/;

// Runs a Supabase write. If the label columns do not exist yet (migration not run),
// retries once without them so saving yaw/pitch/title keeps working.
async function writeWithLabelFallback(run, payload) {
  let res = await run(payload);
  if (res && res.error && MISSING_COLUMN.test(res.error.message || "")) {
    console.warn("[db] Thiếu cột label_tilt/label_rotate — hãy chạy backend/migrations/2026-12-16-label-tilt.sql trên Supabase.");
    const { label_tilt, label_rotate, ...rest } = payload;
    res = await run(rest);
  }
  return res;
}

module.exports = { labelColumns, writeWithLabelFallback };
