-- Migration 003: Phase 5 synchronization enhancements for public.milk_records
-- Safe to run on an existing project with existing farmer records.

ALTER TABLE public.milk_records
  ADD COLUMN IF NOT EXISTS farmer_name TEXT;

-- Prevent duplicate bill numbers for the same farmer on the same date & session
CREATE UNIQUE INDEX IF NOT EXISTS idx_milk_records_user_bill_dedup
  ON public.milk_records (user_id, record_date, session, lower(btrim(bill_number)))
  WHERE bill_number IS NOT NULL AND length(btrim(bill_number)) >= 3;
