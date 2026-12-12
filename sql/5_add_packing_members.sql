-- ใบ Packing List ที่รวมหลาย SO (PO เดียวกัน) เก็บรายการคีย์ใบย่อยที่รวมกันไว้ในคอลัมน์นี้
-- ใบปกติ (SO เดียว) เป็น NULL / ต้องรันก่อนใช้ปุ่ม "Pack selected" ในหน้า Packing
ALTER TABLE public.packing_lists ADD COLUMN IF NOT EXISTS members JSON;
