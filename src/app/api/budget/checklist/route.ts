import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "@/lib/supabase/server";
import { getCurrentMonthKey } from "@/lib/format";

async function requireMom() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const admin = createAdminSupabase();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, role, email")
    .eq("id", user.id)
    .single();

  if (
    !profile ||
    profile.role !== "admin" ||
    profile.email.toLowerCase() !== "manager@example.com"
  ) {
    return {
      error: NextResponse.json(
        { error: "Only Mom can manage this month's budget checklist" },
        { status: 403 }
      ),
    };
  }

  return { admin, userId: user.id };
}

export async function POST(req: Request) {
  const auth = await requireMom();
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";
  const amount = Number(body.amount);

  if (!title || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Item name and valid amount greater than 0 are required" },
      { status: 400 }
    );
  }

  const { data, error } = await auth.admin
    .from("budget_items")
    .insert({
      created_by: auth.userId,
      title,
      recipient_name: "__CHECKLIST__",
      recipient_child_id: null,
      amount,
      purpose: note || "Monthly plan",
      last_sent_month: null,
      last_sent_at: null,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}

export async function PATCH(req: Request) {
  const auth = await requireMom();
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const id = typeof body.id === "string" ? body.id : "";
  const done = Boolean(body.done);

  if (!id) {
    return NextResponse.json({ error: "Missing item id" }, { status: 400 });
  }

  const monthKey = getCurrentMonthKey();

  const { data, error } = await auth.admin
    .from("budget_items")
    .update({
      last_sent_month: done ? monthKey : null,
      last_sent_at: done ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .eq("recipient_name", "__CHECKLIST__")
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}

export async function DELETE(req: Request) {
  const auth = await requireMom();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing item id" }, { status: 400 });
  }

  const { error } = await auth.admin
    .from("budget_items")
    .delete()
    .eq("id", id)
    .eq("recipient_name", "__CHECKLIST__");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
