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
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";
  const targetUserId =
    typeof body.targetUserId === "string" && body.targetUserId
      ? body.targetUserId
      : user.id;

  if (newPassword.length < 6) {
    return NextResponse.json(
      { error: "Password must be at least 6 characters" },
      { status: 400 }
    );
  }

  const admin = createAdminSupabase();

  if (targetUserId !== user.id) {
    const { data: callerProfile } = await admin
      .from("profiles")
      .select("role, email")
      .eq("id", user.id)
      .single();

    if (
      !callerProfile ||
      callerProfile.role !== "admin" ||
      callerProfile.email.toLowerCase() !== "manager@example.com"
    ) {
      return NextResponse.json(
        { error: "Only the manager admin can reset another user's password" },
        { status: 403 }
      );
    }

    const { data: targetProfile } = await admin
      .from("profiles")
      .select("role")
      .eq("id", targetUserId)
      .single();

    if (!targetProfile || targetProfile.role !== "child") {
      return NextResponse.json(
        { error: "Admins can only reset child account passwords" },
        { status: 403 }
      );
    }
  }

  const { error } = await admin.auth.admin.updateUserById(targetUserId, {
    password: newPassword,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
