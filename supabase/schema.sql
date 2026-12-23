-- House Expense Management System - Supabase PostgreSQL Schema
-- Run this in your Supabase SQL Editor if tables are not yet created.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles table (linked 1-to-1 with auth.users, 6 fixed family users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'child')),
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  avatar_color TEXT NOT NULL DEFAULT '#10b981',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Transactions table
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('fund_in', 'transfer', 'external_spend', 'child_spend', 'budget_send')),
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  receiver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_name TEXT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  purpose TEXT NOT NULL,
  location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Monthly Budget Schedule (defaults / scheduled items like House Rent)
CREATE TABLE IF NOT EXISTS public.budget_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_child_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  purpose TEXT NOT NULL,
  last_sent_month TEXT, -- Format: 'YYYY-MM' (e.g. '2026-12'). Prevents sending twice in same month.
  last_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_transactions_sender ON public.transactions(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_receiver ON public.transactions(receiver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_items ENABLE ROW LEVEL SECURITY;

-- Profiles policies: users can view their own profile; admin (Mom) can view all profiles
CREATE POLICY "Profiles readable by owner or admin" ON public.profiles
  FOR SELECT USING (
    auth.uid() = id OR
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

-- Transactions policies: users can view transactions where they are sender or receiver; admin can view all
CREATE POLICY "Transactions readable by participant or admin" ON public.transactions
  FOR SELECT USING (
    auth.uid() = sender_id OR
    auth.uid() = receiver_id OR
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

-- Budget items policies: admin only
CREATE POLICY "Budget items readable by admin" ON public.budget_items
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

CREATE POLICY "Budget items insertable by admin" ON public.budget_items
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

CREATE POLICY "Budget items deletable by admin" ON public.budget_items
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

-- Atomic RPC: Mom adds funds to her account
CREATE OR REPLACE FUNCTION public.add_mom_funds(
  p_mom_id UUID,
  p_amount NUMERIC,
  p_note TEXT DEFAULT 'Funds received'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_role TEXT;
  v_new_balance NUMERIC;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;

  SELECT role INTO v_role FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  IF v_role IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Only Mom (admin) can add funds';
  END IF;

  UPDATE public.profiles
  SET balance = balance + p_amount
  WHERE id = p_mom_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose)
  VALUES ('fund_in', NULL, p_mom_id, 'Mom Wallet', p_amount, COALESCE(NULLIF(TRIM(p_note), ''), 'Funds received'));

  RETURN jsonb_build_object('ok', true, 'balance', v_new_balance);
END;
$$;

-- Atomic RPC: Mom sends money to a child
CREATE OR REPLACE FUNCTION public.send_to_child(
  p_mom_id UUID,
  p_child_id UUID,
  p_amount NUMERIC,
  p_purpose TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_mom_role TEXT;
  v_mom_bal NUMERIC;
  v_child_name TEXT;
  v_child_role TEXT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;

  SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  IF v_mom_role <> 'admin' THEN
    RAISE EXCEPTION 'Only Mom (admin) can distribute funds';
  END IF;
  IF v_mom_bal < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance in Mom account';
  END IF;

  SELECT name, role INTO v_child_name, v_child_role FROM public.profiles WHERE id = p_child_id FOR UPDATE;
  IF v_child_role IS NULL OR v_child_role <> 'child' THEN
    RAISE EXCEPTION 'Invalid child recipient';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = p_mom_id;
  UPDATE public.profiles SET balance = balance + p_amount WHERE id = p_child_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose)
  VALUES ('transfer', p_mom_id, p_child_id, v_child_name, p_amount, COALESCE(NULLIF(TRIM(p_purpose), ''), 'Allowance'));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Grant permissions for Supabase API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;

-- Atomic RPC: Mom sends money to external recipient (daily grocery, vendor, etc.)
CREATE OR REPLACE FUNCTION public.send_to_external(
  p_mom_id UUID,
  p_recipient_name TEXT,
  p_purpose TEXT,
  p_amount NUMERIC
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_mom_role TEXT;
  v_mom_bal NUMERIC;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;
  IF TRIM(COALESCE(p_recipient_name, '')) = '' THEN
    RAISE EXCEPTION 'Recipient name is required';
  END IF;
  IF TRIM(COALESCE(p_purpose, '')) = '' THEN
    RAISE EXCEPTION 'Purpose is required';
  END IF;

  SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  IF v_mom_role <> 'admin' THEN
    RAISE EXCEPTION 'Only Mom (admin) can send external payments';
  END IF;
  IF v_mom_bal < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance in Mom account';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = p_mom_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose)
  VALUES ('external_spend', p_mom_id, NULL, TRIM(p_recipient_name), p_amount, TRIM(p_purpose));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Grant permissions for Supabase API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;

-- Atomic RPC: Child records a spend (reason, where, how much)
CREATE OR REPLACE FUNCTION public.child_spend(
  p_child_id UUID,
  p_amount NUMERIC,
  p_reason TEXT,
  p_location TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_child_bal NUMERIC;
  v_child_role TEXT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;
  IF TRIM(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Reason to spend is required';
  END IF;
  IF TRIM(COALESCE(p_location, '')) = '' THEN
    RAISE EXCEPTION 'Where to spend is required';
  END IF;

  SELECT role, balance INTO v_child_role, v_child_bal FROM public.profiles WHERE id = p_child_id FOR UPDATE;
  IF v_child_role IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  IF v_child_bal < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = p_child_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose, location)
  VALUES ('child_spend', p_child_id, NULL, TRIM(p_location), p_amount, TRIM(p_reason), TRIM(p_location));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Grant permissions for Supabase API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;

-- Atomic RPC: Mom clicks Send on a Monthly Budget Schedule item
CREATE OR REPLACE FUNCTION public.execute_budget_item(
  p_mom_id UUID,
  p_budget_id UUID,
  p_month_key TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_mom_role TEXT;
  v_mom_bal NUMERIC;
  v_item RECORD;
BEGIN
  SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  IF v_mom_role <> 'admin' THEN
    RAISE EXCEPTION 'Only Mom (admin) can execute budget payments';
  END IF;

  SELECT * INTO v_item FROM public.budget_items WHERE id = p_budget_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Budget item not found';
  END IF;

  IF v_item.last_sent_month = p_month_key THEN
    RAISE EXCEPTION 'Already sent for this month (%)', p_month_key;
  END IF;

  IF v_mom_bal < v_item.amount THEN
    RAISE EXCEPTION 'Insufficient balance in Mom account';
  END IF;

  UPDATE public.profiles SET balance = balance - v_item.amount WHERE id = p_mom_id;

  IF v_item.recipient_child_id IS NOT NULL THEN
    UPDATE public.profiles SET balance = balance + v_item.amount WHERE id = v_item.recipient_child_id;
  END IF;

  UPDATE public.budget_items
  SET last_sent_month = p_month_key, last_sent_at = NOW()
  WHERE id = p_budget_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose)
  VALUES ('budget_send', p_mom_id, v_item.recipient_child_id, v_item.recipient_name, v_item.amount, v_item.title || ' — ' || v_item.purpose);

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Grant permissions for Supabase API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
