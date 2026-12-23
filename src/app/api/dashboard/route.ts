import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminSupabase();

  let { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profileError && profileError.code === "PGRST116") {
    // Auto-populate profiles from pre-seeded Supabase Auth users on first run
    const colors: Record<string, string> = {
      "manager@example.com": "#ff5a1f",
      "contributor@example.com": "#0F766E",
      "member1@example.com": "#00a86b",
      "member2@example.com": "#6366f1",
      "member3@example.com": "#ec4899",
      "member4@example.com": "#0ea5e9",
      "member5@example.com": "#f59e0b",
    };
    const { data: listData } = await admin.auth.admin.listUsers({ perPage: 100 });
    const rows = (listData?.users || [])
      .filter((u) => u.email && colors[u.email.toLowerCase()])
      .map((u) => ({
        id: u.id,
        name:
          (u.user_metadata?.name as string) ||
          u.email!.split("@")[0].replace(/^./, (c) => c.toUpperCase()),
        email: u.email!,
        role:
          u.email!.toLowerCase() === "manager@example.com" ||
          u.email!.toLowerCase() === "contributor@example.com"
            ? "admin"
            : "child",
        avatar_color: colors[u.email!.toLowerCase()] || "#10b981",
      }));

    if (rows.length > 0) {
      await admin
        .from("profiles")
        .upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      const retry = await admin
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      profile = retry.data;
      profileError = retry.error;
    }
  }

  if (profileError || !profile) {
    return NextResponse.json(
      {
        error:
          profileError?.message ||
          "Database tables not found. Please run supabase/schema.sql in your Supabase SQL Editor.",
      },
      { status: 500 }
    );
  }

  const isAdmin = profile.role === "admin";
  const isDad = profile.email.toLowerCase() === "contributor@example.com";

  if (isDad) {
    // Contributor shares Manager's household fund balance
    const { data: momProfile } = await admin
      .from("profiles")
      .select("balance")
      .eq("email", "manager@example.com")
      .single();
    if (momProfile) {
      profile.balance = momProfile.balance;
    }
  }

  let children: unknown[] = [];
  let siblings: unknown[] = [];
  if (isAdmin) {
    const { data: childrenData } = await admin
      .from("profiles")
      .select("*")
      .eq("role", "child")
      .order("name", { ascending: true });
    children = childrenData ?? [];
  } else {
    const { data: siblingsData } = await admin
      .from("profiles")
      .select("id, name, role, avatar_color")
      .neq("id", user.id)
      .order("name", { ascending: true });
    siblings = siblingsData ?? [];
  }

  let txQuery = admin
    .from("transactions")
    .select(
      "*, sender:profiles!transactions_sender_id_fkey(name, role), receiver:profiles!transactions_receiver_id_fkey(name, role)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (!isAdmin) {
    txQuery = txQuery.or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`);
  }

  const { data: transactions, error: txError } = await txQuery;
  if (txError) {
    return NextResponse.json({ error: txError.message }, { status: 500 });
  }

  let budgetItems: unknown[] = [];
  let monthlyChecklist: unknown[] = [];
  if (isAdmin) {
    const { data: budgetData } = await admin
      .from("budget_items")
      .select("*")
      .order("created_at", { ascending: false });
    const allBudget = budgetData ?? [];
    budgetItems = allBudget.filter((b) => b.recipient_name !== "__CHECKLIST__");
    monthlyChecklist = allBudget.filter(
      (b) => b.recipient_name === "__CHECKLIST__"
    );
  }

  return NextResponse.json({
    profile,
    children,
    siblings,
    transactions: transactions ?? [],
    budgetItems,
    monthlyChecklist,
  });
}
