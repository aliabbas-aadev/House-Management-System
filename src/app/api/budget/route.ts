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

  const admin = createAdminSupabase();
  const { data: profile } = await admin
    .from("profiles")
    .select("role, email")
    .eq("id", user.id)
    .single();

  if (
    !profile ||
    profile.role !== "admin" ||
    profile.email.toLowerCase() === "contributor@example.com"
  ) {
    return NextResponse.json({ error: "Only Mom can manage budget" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const recipientName =
    typeof body.recipientName === "string" ? body.recipientName.trim() : "";
  const recipientChildId =
    typeof body.recipientChildId === "string" && body.recipientChildId
      ? body.recipientChildId
      : null;
  const purpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
  const amount = Number(body.amount);

  if (!title || !recipientName || !purpose || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Title, recipient, purpose, and valid amount are required" },
      { status: 400 }
    );
  }

  if (recipientChildId) {
    const { data: targetChild } = await admin
      .from("profiles")
      .select("id, role")
      .eq("id", recipientChildId)
      .single();

    if (!targetChild || targetChild.role !== "child") {
      return NextResponse.json(
        { error: "Budget child recipient must be a valid child account" },
        { status: 400 }
      );
    }
  }

  const { data, error } = await admin
    .from("budget_items")
    .insert({
      created_by: user.id,
      title,
      recipient_name: recipientName,
      recipient_child_id: recipientChildId,
      amount,
      purpose,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}

export async function DELETE(req: Request) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminSupabase();
  const { data: profile } = await admin
    .from("profiles")
    .select("role, email")
    .eq("id", user.id)
    .single();

  if (
    !profile ||
    profile.role !== "admin" ||
    profile.email.toLowerCase() === "contributor@example.com"
  ) {
    return NextResponse.json({ error: "Only Mom can delete budget items" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing budget item id" }, { status: 400 });
  }

  const { error } = await admin.from("budget_items").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
