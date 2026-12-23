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
  const amount = Number(body.amount);
  const note = typeof body.note === "string" ? body.note : "Funds received";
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
  const { data: caller } = await admin
    .from("profiles")
    .select("id, email, role")
    .eq("id", user.id)
    .single();

  if (!caller || caller.email.toLowerCase() !== "contributor@example.com") {
    return NextResponse.json(
      { error: "Only the contributor admin can add funds to the household account" },
      { status: 403 }
    );
  }

  const { data: momProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("email", "manager@example.com")
    .single();

  if (!momProfile) {
    return NextResponse.json(
      { error: "Household fund account not found" },
      { status: 404 }
    );
  }

  const finalNote =
    note && note.trim() && note.trim() !== "Funds received"
      ? `${note.trim()} (Added by Dad)`
      : "Funds added by Dad";

  const { data, error } = await admin.rpc("add_mom_funds", {
    p_mom_id: momProfile.id,
    p_amount: amount,
    p_note: finalNote,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data);
}
