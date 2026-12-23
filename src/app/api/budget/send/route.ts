import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "@/lib/supabase/server";
import { getCurrentMonthKey } from "@/lib/format";

export async function POST(req: Request) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const budgetId = typeof body.budgetId === "string" ? body.budgetId : "";
  if (!budgetId) {
    return NextResponse.json({ error: "Missing budgetId" }, { status: 400 });
  }

  const monthKey = getCurrentMonthKey();
  const admin = createAdminSupabase();

  const { data: caller } = await admin
    .from("profiles")
    .select("email")
    .eq("id", user.id)
    .single();

  if (caller?.email?.toLowerCase() === "contributor@example.com") {
    return NextResponse.json(
      { error: "Only Mom can execute budget payments" },
      { status: 403 }
    );
  }

  const { data, error } = await admin.rpc("execute_budget_item", {
    p_mom_id: user.id,
    p_budget_id: budgetId,
    p_month_key: monthKey,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data);
}
