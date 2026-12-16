// Hotspot label columns (degrees; NULL = auto by pitch): label_tilt (rotateX),
// label_rotate (rotateZ) and label_turn (rotateY).

const toLabelNumber = (v) =>
  (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

// Only the fields the client actually sent; null resets to auto.
function labelColumns(src) {
  const out = {};
  if (src && src.labelTilt !== undefined) out.label_tilt = toLabelNumber(src.labelTilt);
  if (src && src.labelRotate !== undefined) out.label_rotate = toLabelNumber(src.labelRotate);
  if (src && src.labelTurn !== undefined) out.label_turn = toLabelNumber(src.labelTurn);
  return out;
}

const MISSING_COLUMN = /label_(tilt|rotate|turn)/;

// Runs a Supabase write. If the label columns do not exist yet (migration not run),
// retries once without them so saving yaw/pitch/title keeps working.
async function writeWithLabelFallback(run, payload) {
  let res = await run(payload);
  if (res && res.error && MISSING_COLUMN.test(res.error.message || "")) {
    console.warn("[db] Thiếu cột label_tilt/label_rotate/label_turn — hãy chạy backend/migrations/2026-12-16-label-tilt.sql trên Supabase.");
    const { label_tilt, label_rotate, label_turn, ...rest } = payload;
    res = await run(rest);
  }
  return res;
}

module.exports = { labelColumns, writeWithLabelFallback };
