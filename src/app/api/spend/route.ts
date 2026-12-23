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
  const amount = Number(body.amount);
  const reason = typeof body.reason === "string" ? body.reason : "";
  const location = typeof body.location === "string" ? body.location : "";

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Please enter a valid amount greater than 0" },
      { status: 400 }
    );
  }

  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc("child_spend", {
    p_child_id: user.id,
    p_amount: amount,
    p_reason: reason,
    p_location: location,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data);
}
