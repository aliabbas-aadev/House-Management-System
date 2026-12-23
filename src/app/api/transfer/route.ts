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

  const body = await req.json();
  const mode = body.mode as "child" | "family" | "external";
  const amount = Number(body.amount);
  const purpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
  const spentAtRaw = typeof body.spentAt === "string" ? body.spentAt : "";

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Please enter a valid amount greater than 0" },
      { status: 400 }
    );
  }

  const admin = createAdminSupabase();

  // Fetch sender profile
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
      { error: "Only Mom manages transfers from the household fund" },
      { status: 403 }
    );
  }

  if (Number(sender.balance) < amount) {
    return NextResponse.json(
      { error: "Insufficient balance in your account" },
      { status: 400 }
    );
  }

  // Family / Sibling transfer (Mom -> Child OR Sibling -> Sibling/Mom)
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

    // Use atomic RPC if Mom -> Child
    if (sender.role === "admin") {
      const { data, error } = await admin.rpc("send_to_child", {
        p_mom_id: user.id,
        p_child_id: targetId,
        p_amount: amount,
        p_purpose: purpose || "Allowance",
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json(data);
    }

    // Sibling -> Sibling / Mom transfer
    const { data: receiver, error: recErr } = await admin
      .from("profiles")
      .select("id, name, balance")
      .eq("id", targetId)
      .single();

    if (recErr || !receiver) {
      return NextResponse.json({ error: "Recipient not found" }, { status: 404 });
    }

    const { error: decErr } = await admin
      .from("profiles")
      .update({ balance: Number(sender.balance) - amount })
      .eq("id", sender.id)
      .gte("balance", amount);

    if (decErr) {
      return NextResponse.json({ error: decErr.message }, { status: 400 });
    }

    const { error: incErr } = await admin
      .from("profiles")
      .update({ balance: Number(receiver.balance) + amount })
      .eq("id", receiver.id);

    if (incErr) {
      return NextResponse.json({ error: incErr.message }, { status: 400 });
    }

    const txTime =
      spentAtRaw && !Number.isNaN(Date.parse(spentAtRaw))
        ? new Date(spentAtRaw).toISOString()
        : new Date().toISOString();

    const { error: txErr } = await admin.from("transactions").insert({
      type: "transfer",
      sender_id: sender.id,
      receiver_id: receiver.id,
      recipient_name: receiver.name,
      amount,
      purpose: purpose || "Transfer",
      created_at: txTime,
    });

    if (txErr) {
      return NextResponse.json({ error: txErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  }

  // External / Spend anywhere (Mom OR Child)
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
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json(data);
    }

    const { error: decErr } = await admin
      .from("profiles")
      .update({ balance: Number(sender.balance) - amount })
      .eq("id", sender.id)
      .gte("balance", amount);

    if (decErr) {
      return NextResponse.json({ error: decErr.message }, { status: 400 });
    }

    const txTime =
      spentAtRaw && !Number.isNaN(Date.parse(spentAtRaw))
        ? new Date(spentAtRaw).toISOString()
        : new Date().toISOString();

    const { error: txErr } = await admin.from("transactions").insert({
      type: "external_spend",
      sender_id: sender.id,
      receiver_id: null,
      recipient_name: recipientName,
      amount,
      purpose,
      created_at: txTime,
    });

    if (txErr) {
      return NextResponse.json({ error: txErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid transfer mode" }, { status: 400 });
}
