-- 2026-12-16: Nhãn hotspot nghiêng theo mặt phẳng (rotateX / rotateZ / rotateY, đơn vị độ).
-- NULL = tự động tính theo pitch (trần / tường / sàn). Có giá trị = admin chỉnh tay.
-- Chạy một lần trong Supabase SQL Editor. An toàn khi chạy lại (IF NOT EXISTS).

ALTER TABLE media_hotspots ADD COLUMN IF NOT EXISTS label_tilt   DOUBLE PRECISION;
ALTER TABLE media_hotspots ADD COLUMN IF NOT EXISTS label_rotate DOUBLE PRECISION;
ALTER TABLE media_hotspots ADD COLUMN IF NOT EXISTS label_turn   DOUBLE PRECISION;

ALTER TABLE mail_hotspots  ADD COLUMN IF NOT EXISTS label_tilt   DOUBLE PRECISION;
ALTER TABLE mail_hotspots  ADD COLUMN IF NOT EXISTS label_rotate DOUBLE PRECISION;
ALTER TABLE mail_hotspots  ADD COLUMN IF NOT EXISTS label_turn   DOUBLE PRECISION;

ALTER TABLE sensors        ADD COLUMN IF NOT EXISTS label_tilt   DOUBLE PRECISION;
ALTER TABLE sensors        ADD COLUMN IF NOT EXISTS label_rotate DOUBLE PRECISION;
ALTER TABLE sensors        ADD COLUMN IF NOT EXISTS label_turn   DOUBLE PRECISION;
