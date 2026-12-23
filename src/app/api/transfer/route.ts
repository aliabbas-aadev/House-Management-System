import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const mode = body.mode as "child" | "family" | "external";
  const amount = Number(body.amount);
  const purpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
  const spentAtRaw = typeof body.spentAt === "string" ? body.spentAt : "";
  const idempotencyKey =
    typeof body.idempotencyKey === "string" && body.idempotencyKey
      ? body.idempotencyKey
      : null;

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Please enter a valid amount greater than 0" },
      { status: 400 }
    );
  }
  if (!idempotencyKey) {
    return NextResponse.json(
      { error: "Missing idempotencyKey" },
      { status: 400 }
    );
  }

  const admin = createAdminSupabase();

  const { data: sender, error: senderErr } = await admin
    .from("profiles")
    .select("id, name, email, role, balance")
    .eq("id", user.id)
    .single();

  if (senderErr || !sender) {
    return NextResponse.json({ error: "Sender profile not found" }, { status: 404 });
  }

  if (sender.email.toLowerCase() === "contributor@example.com") {
    return NextResponse.json(
      { error: "Only the manager admin manages transfers from the household fund" },
      { status: 403 }
    );
  }

  const nowMs = Date.now();
  const parsedMs = spentAtRaw ? Date.parse(spentAtRaw) : NaN;
  if (
    spentAtRaw &&
    (Number.isNaN(parsedMs) ||
      parsedMs > nowMs + 5 * 60 * 1000 ||
      parsedMs < nowMs - 90 * 24 * 60 * 60 * 1000)
  ) {
    return NextResponse.json(
      { error: "Transaction time must be within the last 90 days and not in the future" },
      { status: 400 }
    );
  }
  const txTime = !Number.isNaN(parsedMs)
    ? new Date(parsedMs).toISOString()
    : new Date(nowMs).toISOString();

  // Family / Sibling transfer (Manager -> Child OR Member -> Member/Manager)
  if (mode === "child" || mode === "family") {
    const targetId = typeof body.childId === "string" ? body.childId : "";
    if (!targetId) {
      return NextResponse.json({ error: "Select a recipient" }, { status: 400 });
    }
    if (targetId === user.id) {
      return NextResponse.json(
        { error: "Cannot transfer to yourself" },
        { status: 400 }
      );
    }

    if (sender.role === "admin") {
      const { data, error } = await admin.rpc("send_to_child", {
        p_mom_id: user.id,
        p_child_id: targetId,
        p_amount: amount,
        p_purpose: purpose || "Allowance",
        p_idempotency_key: idempotencyKey,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json(data);
    }

    const { data, error } = await admin.rpc("member_transfer", {
      p_sender_id: sender.id,
      p_receiver_id: targetId,
      p_amount: amount,
      p_purpose: purpose || "Transfer",
      p_created_at: txTime,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(data);
  }

  // External / Spend anywhere (Manager OR Member)
  if (mode === "external") {
    const recipientName =
      typeof body.recipientName === "string" ? body.recipientName.trim() : "";

    if (!recipientName) {
      return NextResponse.json(
        { error: "Recipient name is required" },
        { status: 400 }
      );
    }
    if (!purpose) {
      return NextResponse.json(
        { error: "Purpose is required" },
        { status: 400 }
      );
    }

    if (sender.role === "admin" && !spentAtRaw) {
      const { data, error } = await admin.rpc("send_to_external", {
        p_mom_id: user.id,
        p_recipient_name: recipientName,
        p_purpose: purpose,
        p_amount: amount,
        p_idempotency_key: idempotencyKey,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json(data);
    }

    const { data, error } = await admin.rpc("member_external_spend", {
      p_sender_id: sender.id,
      p_recipient_name: recipientName,
      p_purpose: purpose,
      p_amount: amount,
      p_created_at: txTime,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(data);
  }

  return NextResponse.json({ error: "Invalid transfer mode" }, { status: 400 });
}
