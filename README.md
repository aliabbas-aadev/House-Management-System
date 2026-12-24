# House-Management-System

A full-stack, mobile-first **Family Expense & Shared Household Wallet** (**HousePay**) built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS v4**, and **PostgreSQL (Supabase)**. Designed with a **Liquid Glass + Neomorphic** fintech interface, atomic PostgreSQL transactions, role-based access control, and installable **PWA** support.

---

## Table of Contents
1. [Features & Complete Workflow](#features--complete-workflow)
2. [Tech Stack](#tech-stack)
3. [UI & Design System](#ui--design-system)
4. [Step 1: Clone & Install](#step-1-clone--install)
5. [Step 2: PostgreSQL / Supabase Database Setup (Full SQL)](#step-2-postgresql--supabase-database-setup-full-sql)
6. [Step 3: Environment Variables](#step-3-environment-variables)
7. [Step 4: Create Users & Run Locally](#step-4-create-users--run-locally)
8. [Deploy to Vercel](#deploy-to-vercel)

---

## Features & Complete Workflow

### 1. Three-Tier Role-Based Access Control (RBAC)
- **Contributor Admin (`contributor@example.com`)**:
  - Views the **Shared Household Fund** balance, all family member balances, full transaction history, and **This Month's Budget** (read-only).
  - Exclusively permitted to **Add Funds** into the shared household wallet.
- **Manager Admin (`manager@example.com`)**:
  - Shares and manages the **Shared Household Fund**.
  - Sends allowances to children, records external household payments (daily groceries, utilities, vendors), inspects every child's individual transaction ledger, and resets children's passwords.
  - Manages the **Budget** section with two dedicated tabs:
    - **This Month Budget (Checklist)**: Plan monthly expenses, tick/untick completed items, and automatically track **Total**, **Executed**, and **Left** amounts (independent of wallet balance, no money transferred).
    - **Default Items (Scheduled Auto-Send)**: Recurring monthly bills (e.g., House Rent) that deduct from the household fund when sent and lock for the current month (`YYYY-MM`) to prevent duplicate payments.
- **Family Members / Children (`member1@example.com` – `member5@example.com`)**:
  - Receive allowances into their personal wallets.
  - **Transfer Money** to siblings/family or **Spend Anywhere** via a full-screen fintech transfer flow.
  - Save frequent external recipients (Name, Business/Type, Default Purpose) in browser storage for one-tap repeat transfers.
  - View personal transaction history and reset their own passwords.

### 2. Atomic Financial Integrity
- Every balance mutation (`add_mom_funds`, `send_to_child`, `send_to_external`, `execute_budget_item`) runs inside a PostgreSQL `SECURITY DEFINER` function with `FOR UPDATE` row locking and `CHECK (balance >= 0)` constraints so concurrent requests can never cause negative balances or race conditions.
- No public signup page — accounts are pre-provisioned by the project owner for family privacy.

---

## Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Framework** | Next.js 15 (App Router) | React Server/Client Components, API Route Handlers, Middleware |
| **Language** | TypeScript (Strict) | Type-safe models, API payloads, and UI props |
| **Styling** | Tailwind CSS v4 + Plus Jakarta Sans | Responsive mobile-first layout, Liquid Glass, Dark/Light themes |
| **Icons** | Lucide React | Vector iconography |
| **Database & Auth** | PostgreSQL + Supabase Auth | Relational schema, RLS policies, atomic PL/pgSQL RPCs |
| **PWA** | Web App Manifest + Service Worker | Standalone mobile installability (iOS & Android) |

---

## UI & Design System

- **Liquid Glass Hero Card (`.hero-glass-card`)**: Deep purple (`#5B21B6`) frosted glass balance card layered with radial color orbs (`#BE185D`, `#C2410C`, `#0F766E`), `backdrop-filter: blur(22px) saturate(180%)`, and specular inner borders.
- **Glass Panels (`.glass-panel`)**: Translucent activity lists and empty states that adapt between **Light (`#FAF9F5`)** and **Dark (`#0E0C11`)** themes.
- **Neomorphic Header Controls (`.neu-circle-btn`)**: Soft dual-shadow circular buttons for Theme Toggle, Password Reset, and Logout.
- **Glossy 3D Avatars (`.glossy-avatar`)**: Pastel quick-send avatars with top highlight and bottom depth shading.
- **Full-Screen Fintech Transfer Flow (`SendMoneyModal`)**:
  1. **Choose / Add Recipient**: Select a family member or save a new external recipient.
  2. **Dark Numeric Keypad (`Enter Amount`)**: Full-screen `100dvh` keypad with live wallet balance check.
  3. **Confirm & Receipt**: Editable purpose, timestamp, and instant completion receipt.
- **320px Mobile Responsive & App-Like Lock**: Tested down to `320px` width with horizontal scroll and pinch-zoom disabled (`touch-action: pan-y`, `overflow-x: hidden`).

---

## Step 1: Clone & Install

```bash
git clone https://github.com/aliabbas-aadev/House-Management-System.git
cd House-Management-System
npm install
```

---

## Step 2: PostgreSQL / Supabase Database Setup (Full SQL)

Open the **SQL Editor** in your PostgreSQL / Supabase dashboard and run the entire script below:

```sql
-- House Expense Management System - Hardened Supabase PostgreSQL Schema
-- Run this in your PostgreSQL / Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles table (linked 1-to-1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'child')),
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  avatar_color TEXT NOT NULL DEFAULT '#10b981',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Transactions table (append-only ledger with optional idempotency key)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('fund_in', 'transfer', 'external_spend', 'child_spend', 'budget_send')),
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  receiver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_name TEXT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  purpose TEXT NOT NULL,
  location TEXT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Monthly Budget Schedule & Checklist
CREATE TABLE IF NOT EXISTS public.budget_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_child_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  purpose TEXT NOT NULL,
  last_sent_month TEXT,
  last_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Atomic Idempotency Records (concurrency-safe deduplication & payload verification)
CREATE TABLE IF NOT EXISTS public.idempotency_records (
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (actor_id, idempotency_key)
);

-- Safe migration for existing databases
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_idempotency_key_key;

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_transactions_sender ON public.transactions(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_receiver ON public.transactions(receiver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_idempotency_key ON public.transactions(idempotency_key);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_records ENABLE ROW LEVEL SECURITY;

-- Non-recursive admin helper (prevents infinite RLS recursion on profiles)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- RLS Policies (read-only for authenticated users; mutations happen via server-side service_role RPCs)
DROP POLICY IF EXISTS "Profiles readable by owner or admin" ON public.profiles;
CREATE POLICY "Profiles readable by owner or admin" ON public.profiles
  FOR SELECT USING (
    auth.uid() = id OR public.is_admin()
  );

DROP POLICY IF EXISTS "Transactions readable by participant or admin" ON public.transactions;
CREATE POLICY "Transactions readable by participant or admin" ON public.transactions
  FOR SELECT USING (
    auth.uid() = sender_id OR auth.uid() = receiver_id OR public.is_admin()
  );

DROP POLICY IF EXISTS "Budget items readable by admin" ON public.budget_items;
CREATE POLICY "Budget items readable by admin" ON public.budget_items
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Budget items insertable by admin" ON public.budget_items;
CREATE POLICY "Budget items insertable by admin" ON public.budget_items
  FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Budget items deletable by admin" ON public.budget_items;
CREATE POLICY "Budget items deletable by admin" ON public.budget_items
  FOR DELETE USING (public.is_admin());

-- Atomic RPC: Add funds to household wallet (service_role only)
CREATE OR REPLACE FUNCTION public.add_mom_funds(
  p_mom_id UUID,
  p_amount NUMERIC,
  p_note TEXT DEFAULT 'Funds received',
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_new_balance NUMERIC;
  v_tx_id UUID;
  v_payload_hash TEXT := encode(digest(p_amount::TEXT || '|' || COALESCE(TRIM(p_note), ''), 'sha256'), 'hex');
  v_claimed UUID;
  v_existing RECORD;
  v_resp JSONB;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    INSERT INTO public.idempotency_records (actor_id, idempotency_key, operation, payload_hash)
    VALUES (p_mom_id, p_idempotency_key, 'add_mom_funds', v_payload_hash)
    ON CONFLICT (actor_id, idempotency_key) DO NOTHING
    RETURNING actor_id INTO v_claimed;

    IF v_claimed IS NULL THEN
      SELECT * INTO v_existing
      FROM public.idempotency_records
      WHERE actor_id = p_mom_id AND idempotency_key = p_idempotency_key
      FOR UPDATE;

      IF v_existing.operation <> 'add_mom_funds' OR v_existing.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'Idempotency key reused with different payload';
      END IF;
      IF v_existing.response IS NOT NULL THEN
        RETURN v_existing.response;
      END IF;
    END IF;
  END IF;

  SELECT role INTO v_role FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  IF v_role IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Only admin can add funds';
  END IF;

  UPDATE public.profiles
  SET balance = balance + p_amount
  WHERE id = p_mom_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose, idempotency_key)
  VALUES ('fund_in', NULL, p_mom_id, 'Household Wallet', p_amount, COALESCE(NULLIF(TRIM(p_note), ''), 'Funds received'), p_idempotency_key)
  RETURNING id INTO v_tx_id;

  v_resp := jsonb_build_object('ok', true, 'balance', v_new_balance, 'transactionId', v_tx_id);

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE public.idempotency_records
    SET response = v_resp
    WHERE actor_id = p_mom_id AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_resp;
END;
$$;

-- Atomic RPC: Admin sends money to a child (service_role only)
CREATE OR REPLACE FUNCTION public.send_to_child(
  p_mom_id UUID,
  p_child_id UUID,
  p_amount NUMERIC,
  p_purpose TEXT,
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mom_role TEXT;
  v_mom_bal NUMERIC;
  v_child_name TEXT;
  v_child_role TEXT;
  v_tx_id UUID;
  v_payload_hash TEXT := encode(digest(p_child_id::TEXT || '|' || p_amount::TEXT || '|' || COALESCE(TRIM(p_purpose), ''), 'sha256'), 'hex');
  v_claimed UUID;
  v_existing RECORD;
  v_resp JSONB;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    INSERT INTO public.idempotency_records (actor_id, idempotency_key, operation, payload_hash)
    VALUES (p_mom_id, p_idempotency_key, 'send_to_child', v_payload_hash)
    ON CONFLICT (actor_id, idempotency_key) DO NOTHING
    RETURNING actor_id INTO v_claimed;

    IF v_claimed IS NULL THEN
      SELECT * INTO v_existing
      FROM public.idempotency_records
      WHERE actor_id = p_mom_id AND idempotency_key = p_idempotency_key
      FOR UPDATE;

      IF v_existing.operation <> 'send_to_child' OR v_existing.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'Idempotency key reused with different payload';
      END IF;
      IF v_existing.response IS NOT NULL THEN
        RETURN v_existing.response;
      END IF;
    END IF;
  END IF;

  -- Lock profiles in deterministic UUID order to prevent deadlocks
  IF p_mom_id < p_child_id THEN
    SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
    SELECT name, role INTO v_child_name, v_child_role FROM public.profiles WHERE id = p_child_id FOR UPDATE;
  ELSE
    SELECT name, role INTO v_child_name, v_child_role FROM public.profiles WHERE id = p_child_id FOR UPDATE;
    SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  END IF;

  IF v_mom_role IS NULL OR v_mom_role <> 'admin' THEN
    RAISE EXCEPTION 'Only admin can distribute funds';
  END IF;
  IF v_mom_bal < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;
  IF v_child_role IS NULL OR v_child_role <> 'child' THEN
    RAISE EXCEPTION 'Invalid child recipient';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = p_mom_id;
  UPDATE public.profiles SET balance = balance + p_amount WHERE id = p_child_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose, idempotency_key)
  VALUES ('transfer', p_mom_id, p_child_id, v_child_name, p_amount, COALESCE(NULLIF(TRIM(p_purpose), ''), 'Allowance'), p_idempotency_key)
  RETURNING id INTO v_tx_id;

  v_resp := jsonb_build_object('ok', true, 'transactionId', v_tx_id);

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE public.idempotency_records
    SET response = v_resp
    WHERE actor_id = p_mom_id AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_resp;
END;
$$;

-- Atomic RPC: Admin sends money to external recipient (service_role only)
CREATE OR REPLACE FUNCTION public.send_to_external(
  p_mom_id UUID,
  p_recipient_name TEXT,
  p_purpose TEXT,
  p_amount NUMERIC,
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mom_role TEXT;
  v_mom_bal NUMERIC;
  v_tx_id UUID;
  v_payload_hash TEXT := encode(digest(COALESCE(TRIM(p_recipient_name), '') || '|' || p_amount::TEXT || '|' || COALESCE(TRIM(p_purpose), ''), 'sha256'), 'hex');
  v_claimed UUID;
  v_existing RECORD;
  v_resp JSONB;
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

  IF p_idempotency_key IS NOT NULL THEN
    INSERT INTO public.idempotency_records (actor_id, idempotency_key, operation, payload_hash)
    VALUES (p_mom_id, p_idempotency_key, 'send_to_external', v_payload_hash)
    ON CONFLICT (actor_id, idempotency_key) DO NOTHING
    RETURNING actor_id INTO v_claimed;

    IF v_claimed IS NULL THEN
      SELECT * INTO v_existing
      FROM public.idempotency_records
      WHERE actor_id = p_mom_id AND idempotency_key = p_idempotency_key
      FOR UPDATE;

      IF v_existing.operation <> 'send_to_external' OR v_existing.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'Idempotency key reused with different payload';
      END IF;
      IF v_existing.response IS NOT NULL THEN
        RETURN v_existing.response;
      END IF;
    END IF;
  END IF;

  SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  IF v_mom_role <> 'admin' THEN
    RAISE EXCEPTION 'Only admin can send external payments';
  END IF;
  IF v_mom_bal < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = p_mom_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose, idempotency_key)
  VALUES ('external_spend', p_mom_id, NULL, TRIM(p_recipient_name), p_amount, TRIM(p_purpose), p_idempotency_key)
  RETURNING id INTO v_tx_id;

  v_resp := jsonb_build_object('ok', true, 'transactionId', v_tx_id);

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE public.idempotency_records
    SET response = v_resp
    WHERE actor_id = p_mom_id AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_resp;
END;
$$;

-- Atomic RPC: Member-to-member (sibling/family) transfer with deadlock-safe row locking
CREATE OR REPLACE FUNCTION public.member_transfer(
  p_sender_id UUID,
  p_receiver_id UUID,
  p_amount NUMERIC,
  p_purpose TEXT,
  p_created_at TIMESTAMPTZ DEFAULT NOW(),
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_bal NUMERIC;
  v_receiver_name TEXT;
  v_tx_id UUID;
  v_payload_hash TEXT := encode(digest(p_receiver_id::TEXT || '|' || p_amount::TEXT || '|' || COALESCE(TRIM(p_purpose), ''), 'sha256'), 'hex');
  v_claimed UUID;
  v_existing RECORD;
  v_resp JSONB;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;
  IF p_sender_id = p_receiver_id THEN
    RAISE EXCEPTION 'Cannot transfer to yourself';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    INSERT INTO public.idempotency_records (actor_id, idempotency_key, operation, payload_hash)
    VALUES (p_sender_id, p_idempotency_key, 'member_transfer', v_payload_hash)
    ON CONFLICT (actor_id, idempotency_key) DO NOTHING
    RETURNING actor_id INTO v_claimed;

    IF v_claimed IS NULL THEN
      SELECT * INTO v_existing
      FROM public.idempotency_records
      WHERE actor_id = p_sender_id AND idempotency_key = p_idempotency_key
      FOR UPDATE;

      IF v_existing.operation <> 'member_transfer' OR v_existing.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'Idempotency key reused with different payload';
      END IF;
      IF v_existing.response IS NOT NULL THEN
        RETURN v_existing.response;
      END IF;
    END IF;
  END IF;

  -- Lock in deterministic UUID order to avoid deadlocks
  IF p_sender_id < p_receiver_id THEN
    SELECT balance INTO v_sender_bal FROM public.profiles WHERE id = p_sender_id FOR UPDATE;
    SELECT name INTO v_receiver_name FROM public.profiles WHERE id = p_receiver_id FOR UPDATE;
  ELSE
    SELECT name INTO v_receiver_name FROM public.profiles WHERE id = p_receiver_id FOR UPDATE;
    SELECT balance INTO v_sender_bal FROM public.profiles WHERE id = p_sender_id FOR UPDATE;
  END IF;

  IF v_sender_bal IS NULL THEN
    RAISE EXCEPTION 'Sender not found';
  END IF;
  IF v_receiver_name IS NULL THEN
    RAISE EXCEPTION 'Recipient not found';
  END IF;
  IF v_sender_bal < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = p_sender_id;
  UPDATE public.profiles SET balance = balance + p_amount WHERE id = p_receiver_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose, created_at, idempotency_key)
  VALUES ('transfer', p_sender_id, p_receiver_id, v_receiver_name, p_amount, COALESCE(NULLIF(TRIM(p_purpose), ''), 'Transfer'), COALESCE(p_created_at, NOW()), p_idempotency_key)
  RETURNING id INTO v_tx_id;

  v_resp := jsonb_build_object('ok', true, 'transactionId', v_tx_id);

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE public.idempotency_records
    SET response = v_resp
    WHERE actor_id = p_sender_id AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_resp;
END;
$$;

-- Atomic RPC: Member external spend (service_role only)
CREATE OR REPLACE FUNCTION public.member_external_spend(
  p_sender_id UUID,
  p_recipient_name TEXT,
  p_purpose TEXT,
  p_amount NUMERIC,
  p_created_at TIMESTAMPTZ DEFAULT NOW(),
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_bal NUMERIC;
  v_tx_id UUID;
  v_payload_hash TEXT := encode(digest(COALESCE(TRIM(p_recipient_name), '') || '|' || p_amount::TEXT || '|' || COALESCE(TRIM(p_purpose), ''), 'sha256'), 'hex');
  v_claimed UUID;
  v_existing RECORD;
  v_resp JSONB;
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

  IF p_idempotency_key IS NOT NULL THEN
    INSERT INTO public.idempotency_records (actor_id, idempotency_key, operation, payload_hash)
    VALUES (p_sender_id, p_idempotency_key, 'member_external_spend', v_payload_hash)
    ON CONFLICT (actor_id, idempotency_key) DO NOTHING
    RETURNING actor_id INTO v_claimed;

    IF v_claimed IS NULL THEN
      SELECT * INTO v_existing
      FROM public.idempotency_records
      WHERE actor_id = p_sender_id AND idempotency_key = p_idempotency_key
      FOR UPDATE;

      IF v_existing.operation <> 'member_external_spend' OR v_existing.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'Idempotency key reused with different payload';
      END IF;
      IF v_existing.response IS NOT NULL THEN
        RETURN v_existing.response;
      END IF;
    END IF;
  END IF;

  SELECT balance INTO v_sender_bal FROM public.profiles WHERE id = p_sender_id FOR UPDATE;
  IF v_sender_bal IS NULL THEN
    RAISE EXCEPTION 'Sender not found';
  END IF;
  IF v_sender_bal < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = p_sender_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose, created_at, idempotency_key)
  VALUES ('external_spend', p_sender_id, NULL, TRIM(p_recipient_name), p_amount, TRIM(p_purpose), COALESCE(p_created_at, NOW()), p_idempotency_key)
  RETURNING id INTO v_tx_id;

  v_resp := jsonb_build_object('ok', true, 'transactionId', v_tx_id);

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE public.idempotency_records
    SET response = v_resp
    WHERE actor_id = p_sender_id AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_resp;
END;
$$;

-- Atomic RPC: Execute scheduled budget default item once per server-derived month
CREATE OR REPLACE FUNCTION public.execute_budget_item(
  p_mom_id UUID,
  p_budget_id UUID,
  p_month_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mom_role TEXT;
  v_mom_bal NUMERIC;
  v_child_role TEXT;
  v_item RECORD;
  v_current_month TEXT := to_char(NOW() AT TIME ZONE 'Asia/Karachi', 'YYYY-MM');
BEGIN
  SELECT * INTO v_item FROM public.budget_items WHERE id = p_budget_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Budget item not found';
  END IF;

  IF v_item.recipient_name = '__CHECKLIST__' THEN
    RAISE EXCEPTION 'Checklist items cannot be executed as payments';
  END IF;

  IF v_item.last_sent_month = v_current_month THEN
    RAISE EXCEPTION 'Already sent for this month (%)', v_current_month;
  END IF;

  -- Lock profiles in deterministic UUID order to prevent deadlocks
  IF v_item.recipient_child_id IS NOT NULL THEN
    IF p_mom_id < v_item.recipient_child_id THEN
      SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
      SELECT role INTO v_child_role FROM public.profiles WHERE id = v_item.recipient_child_id FOR UPDATE;
    ELSE
      SELECT role INTO v_child_role FROM public.profiles WHERE id = v_item.recipient_child_id FOR UPDATE;
      SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
    END IF;
    IF v_child_role IS NULL OR v_child_role <> 'child' THEN
      RAISE EXCEPTION 'Budget recipient must be a child account';
    END IF;
  ELSE
    SELECT role, balance INTO v_mom_role, v_mom_bal FROM public.profiles WHERE id = p_mom_id FOR UPDATE;
  END IF;

  IF v_mom_role IS NULL OR v_mom_role <> 'admin' THEN
    RAISE EXCEPTION 'Only admin can execute budget payments';
  END IF;
  IF v_mom_bal < v_item.amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  IF v_item.recipient_child_id IS NOT NULL THEN
    UPDATE public.profiles SET balance = balance + v_item.amount WHERE id = v_item.recipient_child_id;
  END IF;

  UPDATE public.profiles SET balance = balance - v_item.amount WHERE id = p_mom_id;

  UPDATE public.budget_items
  SET last_sent_month = v_current_month, last_sent_at = NOW()
  WHERE id = p_budget_id;

  INSERT INTO public.transactions (type, sender_id, receiver_id, recipient_name, amount, purpose)
  VALUES ('budget_send', p_mom_id, v_item.recipient_child_id, v_item.recipient_name, v_item.amount, v_item.title || ' — ' || v_item.purpose);

  RETURN jsonb_build_object('ok', true, 'month', v_current_month);
END;
$$;

-- Strict permissions: revoke direct table writes & RPC execution from anon/authenticated; only service_role (Next.js API) can mutate
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.profiles, public.transactions, public.budget_items TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

REVOKE ALL ON FUNCTION public.add_mom_funds(UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.send_to_child(UUID, UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.send_to_external(UUID, TEXT, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_transfer(UUID, UUID, NUMERIC, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_external_spend(UUID, TEXT, TEXT, NUMERIC, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.execute_budget_item(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.add_mom_funds(UUID, NUMERIC, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.send_to_child(UUID, UUID, NUMERIC, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.send_to_external(UUID, TEXT, TEXT, NUMERIC, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.member_transfer(UUID, UUID, NUMERIC, TEXT, TIMESTAMPTZ, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.member_external_spend(UUID, TEXT, TEXT, NUMERIC, TIMESTAMPTZ, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.execute_budget_item(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
```

---

## Step 3: Environment Variables

Create a `.env.local` file in the root directory (never commit this file):

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-secret-key
```

---

## Step 4: Create Users & Run Locally

1. In your **Supabase Dashboard → Authentication → Users**, create your family users (with **Auto Confirm User** enabled):
   - `manager@example.com` (Manager Admin)
   - `contributor@example.com` (Contributor Admin)
   - `member1@example.com` through `member5@example.com` (Family Members)
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000` and sign in — `public.profiles` will automatically sync on first login.

---

## Deploy to Vercel

1. Push your code to GitHub (excluding `.env.local`, `.next/`, and `node_modules/`).
2. Import the repository in **Vercel** and add the 3 environment variables from `.env.local` in **Project Settings → Environment Variables**.
3. Deploy!
