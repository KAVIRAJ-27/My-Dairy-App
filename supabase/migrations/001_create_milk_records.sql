-- Migration 001: Create public.milk_records table with strict numeric constraints and Row Level Security (RLS)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.milk_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  record_date DATE NOT NULL,
  session TEXT NOT NULL CHECK (session IN ('morning', 'evening')),
  milk_type TEXT NOT NULL DEFAULT 'buffalo' CHECK (milk_type IN ('cow', 'buffalo', 'mixed')),
  bill_number TEXT,
  milk_quantity NUMERIC(8, 2) NOT NULL CHECK (milk_quantity > 0),
  fat_percentage NUMERIC(5, 2) NOT NULL CHECK (fat_percentage > 0 AND fat_percentage <= 20),
  snf_percentage NUMERIC(5, 2) NOT NULL CHECK (snf_percentage > 0 AND snf_percentage <= 20),
  protein_percentage NUMERIC(5, 2) CHECK (
    protein_percentage IS NULL
    OR (protein_percentage > 0 AND protein_percentage <= 15)
  ),
  rate_per_litre NUMERIC(8, 2) CHECK (
    rate_per_litre IS NULL
    OR rate_per_litre >= 0
  ),
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  society_name TEXT,
  farmer_code TEXT,
  receipt_image_path TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for fast farmer-scoped chronological queries
CREATE INDEX IF NOT EXISTS idx_milk_records_user_date
  ON public.milk_records (user_id, record_date DESC, created_at DESC);

-- Automatic updated_at maintenance
CREATE OR REPLACE FUNCTION public.set_milk_records_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_milk_records_updated_at ON public.milk_records;
CREATE TRIGGER trg_milk_records_updated_at
  BEFORE UPDATE ON public.milk_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_milk_records_updated_at();

-- Enable Row Level Security (RLS)
ALTER TABLE public.milk_records ENABLE ROW LEVEL SECURITY;

-- Farmers can only read, insert, update, and delete their own records
DROP POLICY IF EXISTS "Farmers can view own milk records" ON public.milk_records;
CREATE POLICY "Farmers can view own milk records"
  ON public.milk_records
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Farmers can insert own milk records" ON public.milk_records;
CREATE POLICY "Farmers can insert own milk records"
  ON public.milk_records
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Farmers can update own milk records" ON public.milk_records;
CREATE POLICY "Farmers can update own milk records"
  ON public.milk_records
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Farmers can delete own milk records" ON public.milk_records;
CREATE POLICY "Farmers can delete own milk records"
  ON public.milk_records
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
