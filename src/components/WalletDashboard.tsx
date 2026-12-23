"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BudgetItem, Profile, Transaction } from "@/types/database";
import {
  formatMonthLabel,
  formatRs,
  getCurrentMonthKey,
} from "@/lib/format";
import { TransactionList } from "./TransactionList";
import { SendMoneyModal } from "./SendMoneyModal";
import { ThemeToggle } from "./ThemeToggle";
import {
  CalendarCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  Home,
  KeyRound,
  LogOut,
  Plus,
  PlusCircle,
  Send,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";

type TabKey = "home" | "kids" | "budget" | "history";

export function WalletDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [children, setChildren] = useState<Profile[]>([]);
  const [siblings, setSiblings] = useState<
    { id: string; name: string; role: string; avatar_color: string }[]
  >([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgetItems, setBudgetItems] = useState<BudgetItem[]>([]);
  const [monthlyChecklist, setMonthlyChecklist] = useState<BudgetItem[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [budgetSubTab, setBudgetSubTab] = useState<"monthly" | "defaults">(
    "monthly"
  );
  const [hideBalance, setHideBalance] = useState(false);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [txFilter, setTxFilter] = useState<string>("all");

  // Modals
  const [showAddFunds, setShowAddFunds] = useState(false);
  const [showSendMoney, setShowSendMoney] = useState(false);
  const [sendMode, setSendMode] = useState<"child" | "external">("child");
  const [showAddBudget, setShowAddBudget] = useState(false);
  const [resetTarget, setResetTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Forms
  const [fundAmount, setFundAmount] = useState("");
  const [fundNote, setFundNote] = useState("");
  const [fundIdempotencyKey, setFundIdempotencyKey] = useState("");

  const [targetChildId, setTargetChildId] = useState("");

  const [budgetTitle, setBudgetTitle] = useState("");
  const [budgetRecipient, setBudgetRecipient] = useState("");
  const [budgetChildId, setBudgetChildId] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetPurpose, setBudgetPurpose] = useState("");

  const [showAddChecklist, setShowAddChecklist] = useState(false);
  const [checklistTitle, setChecklistTitle] = useState("");
  const [checklistAmount, setChecklistAmount] = useState("");
  const [checklistNote, setChecklistNote] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const currentMonthKey = getCurrentMonthKey();

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Failed to load" });
        return;
      }
      setProfile(data.profile);
      setChildren(data.children || []);
      setSiblings(data.siblings || []);
      setTransactions(data.transactions || []);
      setBudgetItems(data.budgetItems || []);
      setMonthlyChecklist(data.monthlyChecklist || []);
      const list = data.children?.length ? data.children : data.siblings || [];
      if (list.length > 0 && !targetChildId) {
        setTargetChildId(list[0].id);
      }
    } catch {
      setFeedback({ type: "error", text: "Network error loading dashboard" });
    } finally {
      setLoading(false);
    }
  }, [router, targetChildId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Keep Supabase auth session refreshed indefinitely on focus & every 15 mins
  useEffect(() => {
    const supabase = createClient();
    const refreshSession = () => {
      supabase.auth.getSession().catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshSession();
      }
    };
    const interval = setInterval(refreshSession, 15 * 60 * 1000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  async function handleAddFunds(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const key =
      fundIdempotencyKey ||
      (typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    if (!fundIdempotencyKey) setFundIdempotencyKey(key);

    try {
      const res = await fetch("/api/funds/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(fundAmount),
          note: fundNote,
          idempotencyKey: key,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error });
        return;
      }
      setFundAmount("");
      setFundNote("");
      setFundIdempotencyKey("");
      setShowAddFunds(false);
      setFeedback({ type: "success", text: "Funds added to your wallet!" });
      await loadDashboard();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error adding funds. You can safely retry.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateBudget(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const chosenChild = children.find((c) => c.id === budgetChildId);
    const res = await fetch("/api/budget", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: budgetTitle,
        recipientName: chosenChild ? chosenChild.name : budgetRecipient,
        recipientChildId: budgetChildId || null,
        amount: Number(budgetAmount),
        purpose: budgetPurpose,
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: "error", text: data.error });
      return;
    }
    setBudgetTitle("");
    setBudgetRecipient("");
    setBudgetChildId("");
    setBudgetAmount("");
    setBudgetPurpose("");
    setShowAddBudget(false);
    setFeedback({ type: "success", text: "Monthly budget item added!" });
    await loadDashboard();
  }

  async function handleExecuteBudget(item: BudgetItem) {
    setSubmitting(true);
    setFeedback(null);
    const res = await fetch("/api/budget/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ budgetId: item.id }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: "error", text: data.error });
      return;
    }
    setFeedback({
      type: "success",
      text: `${item.title} (${formatRs(item.amount)}) sent for ${formatMonthLabel(currentMonthKey)}!`,
    });
    await loadDashboard();
  }

  async function handleDeleteBudget(id: string) {
    const res = await fetch(`/api/budget?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      await loadDashboard();
    }
  }

  async function handleAddChecklist(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const res = await fetch("/api/budget/checklist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: checklistTitle,
        amount: Number(checklistAmount),
        note: checklistNote,
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: "error", text: data.error });
      return;
    }
    setChecklistTitle("");
    setChecklistAmount("");
    setChecklistNote("");
    setShowAddChecklist(false);
    await loadDashboard();
  }

  async function handleToggleChecklist(item: BudgetItem) {
    const isDone = item.last_sent_month === currentMonthKey;
    const res = await fetch("/api/budget/checklist", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, done: !isDone }),
    });
    if (res.ok) {
      await loadDashboard();
    }
  }

  async function handleDeleteChecklist(id: string) {
    const res = await fetch(`/api/budget/checklist?id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadDashboard();
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword !== confirmPassword) {
      setFeedback({ type: "error", text: "Passwords do not match" });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUserId: resetTarget.id,
        newPassword,
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: "error", text: data.error });
      return;
    }
    const targetName = resetTarget.name;
    setResetTarget(null);
    setNewPassword("");
    setConfirmPassword("");
    setFeedback({
      type: "success",
      text: `Password updated for ${targetName}!`,
    });
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9]">
        <div className="animate-pulse flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl nayapay-gradient" />
          <p className="text-sm text-slate-500 font-medium">
            Loading HousePay...
          </p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center space-y-3 border border-slate-100">
          <p className="text-red-600 font-semibold">
            {feedback?.text || "Unable to load profile"}
          </p>
          <button
            onClick={handleLogout}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm"
          >
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  const isAdmin = profile.role === "admin";
  const isDad = profile.email.toLowerCase() === "contributor@example.com";
  const isMom = isAdmin && !isDad;
  const selectedChild = children.find((c) => c.id === selectedChildId) || null;
  const childTransactions = selectedChild
    ? transactions.filter(
        (t) =>
          t.sender_id === selectedChild.id || t.receiver_id === selectedChild.id
      )
    : [];

  const filteredTransactions =
    txFilter === "all"
      ? transactions
      : transactions.filter((t) => t.type === txFilter);

  const totalKidsBalance = children.reduce(
    (sum, c) => sum + Number(c.balance),
    0
  );

  return (
    <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0E0C11] pb-28 overflow-x-hidden">
      {/* Header matching Home v2 redesign */}
      <header className="max-w-md mx-auto px-4 pt-6 pb-2 flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-[#F4F1F6] truncate leading-tight">
            Hi, {profile.name}
          </h1>
          <div className="text-xs text-slate-500 dark:text-[#C9C3D0] truncate">
            HousePay · {isAdmin ? `${profile.name} (Admin)` : "Family"}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle />
          <button
            onClick={() =>
              setResetTarget({ id: profile.id, name: profile.name })
            }
            className="w-9 h-9 sm:w-10 sm:h-10 neu-circle-btn rounded-full text-slate-700 dark:text-[#E7E2EA] flex items-center justify-center transition cursor-pointer"
            aria-label="Change password"
            title="Change password"
          >
            <KeyRound className="w-4 h-4" />
          </button>
          <button
            onClick={handleLogout}
            className="w-9 h-9 sm:w-10 sm:h-10 neu-circle-btn rounded-full text-slate-700 dark:text-[#E7E2EA] flex items-center justify-center transition cursor-pointer"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 pt-3 space-y-5">
        {feedback && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
              feedback.type === "error"
                ? "bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-100 dark:border-red-500/25"
                : "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-500/25"
            }`}
          >
            <span className="min-w-0 break-words">{feedback.text}</span>
            <button
              onClick={() => setFeedback(null)}
              className="text-current opacity-60 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* HOME TAB */}
        {activeTab === "home" && (
          <>
            {/* Glassmorphic Purple Hero Card with Colored Orbs */}
            <section className="hero-glass-card rounded-[28px] sm:rounded-[32px] p-4 sm:p-5 text-white">
              <div
                aria-hidden="true"
                className="absolute -z-10 w-52 h-52 rounded-full bg-[#BE185D] -right-14 -top-16"
              />
              <div
                aria-hidden="true"
                className="absolute -z-10 w-48 h-48 rounded-full bg-[#C2410C] -left-16 -bottom-24"
              />
              <div
                aria-hidden="true"
                className="absolute -z-10 w-32 h-32 rounded-full bg-[#0F766E] -right-8 -bottom-10"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-semibold text-white/95">
                  {isAdmin ? "Shared Household Fund" : "Available balance"}
                </span>
                <button
                  onClick={() => setHideBalance(!hideBalance)}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-black/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] text-white flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="Show or hide balance"
                >
                  {hideBalance ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              <div className="mt-1 text-3xl sm:text-[42px] leading-tight font-extrabold tracking-tight">
                {hideBalance ? "Rs. ••••" : formatRs(profile.balance)}
              </div>
              <div className="text-xs text-white/85 mt-0.5 truncate">
                {profile.email}
                {isAdmin && (
                  <span className="ml-2 text-white/90">
                    • Kids: {hideBalance ? "••••" : formatRs(totalKidsBalance)}
                  </span>
                )}
              </div>

              {/* Action Buttons */}
              {isDad ? (
                <div className="flex gap-2.5 mt-4">
                  <button
                    onClick={() => {
                      setFundIdempotencyKey(
                        typeof crypto !== "undefined" && "randomUUID" in crypto
                          ? crypto.randomUUID()
                          : `${Date.now()}-${Math.random().toString(36).slice(2)}`
                      );
                      setShowAddFunds(true);
                    }}
                    className="flex-1 h-11 sm:h-12 rounded-2xl bg-white text-[#9A3412] shadow-[inset_0_-3px_6px_rgba(194,65,12,0.2),0_8px_18px_rgba(0,0,0,0.3)] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4 shrink-0" />
                    Add funds
                  </button>
                  <button
                    onClick={() => setActiveTab("history")}
                    className="flex-1 h-11 sm:h-12 rounded-2xl border border-white/45 bg-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <History className="w-4 h-4 shrink-0" />
                    Activity
                  </button>
                </div>
              ) : isMom ? (
                <div className="grid grid-cols-2 gap-2.5 mt-4">
                  <button
                    onClick={() => {
                      setTargetChildId("");
                      setSendMode("child");
                      setShowSendMoney(true);
                    }}
                    className="h-11 sm:h-12 rounded-2xl bg-white text-[#9A3412] shadow-[inset_0_-3px_6px_rgba(194,65,12,0.2),0_8px_18px_rgba(0,0,0,0.3)] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    Send money
                  </button>
                  <button
                    onClick={() => setActiveTab("budget")}
                    className="h-11 sm:h-12 rounded-2xl border border-white/45 bg-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                    Budget
                  </button>
                </div>
              ) : (
                <div className="flex gap-2.5 mt-4">
                  <button
                    onClick={() => {
                      setTargetChildId("");
                      setSendMode("child");
                      setShowSendMoney(true);
                    }}
                    className="flex-1 h-11 sm:h-12 rounded-2xl bg-white text-[#9A3412] shadow-[inset_0_-3px_6px_rgba(194,65,12,0.2),0_8px_18px_rgba(0,0,0,0.3)] font-extrabold text-xs sm:text-sm cursor-pointer"
                  >
                    Transfer money
                  </button>
                  <button
                    onClick={() => {
                      setTargetChildId("");
                      setSendMode("external");
                      setShowSendMoney(true);
                    }}
                    className="flex-1 h-11 sm:h-12 rounded-2xl border border-white/45 bg-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] text-white font-bold text-xs sm:text-sm cursor-pointer"
                  >
                    Spend anywhere
                  </button>
                </div>
              )}
            </section>

            {/* Glossy 3D Family Avatars Strip */}
            {isMom ? (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F4F1F6]">
                    Send to kids
                  </h2>
                  <button
                    onClick={() => setActiveTab("kids")}
                    className="text-xs font-bold text-[#ff5a1f] dark:text-[#FF8A5C] cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {children.map((child, idx) => {
                    const pastel = ["#FF8A5C", "#A5A8FF", "#4FD1A1", "#FBC04A", "#F58CC0"][idx % 5];
                    return (
                      <button
                        key={child.id}
                        onClick={() => {
                          setTargetChildId(child.id);
                          setSendMode("child");
                          setShowSendMoney(true);
                        }}
                        className="flex flex-col items-center gap-1.5 py-1 text-slate-800 dark:text-[#F4F1F6] cursor-pointer min-w-0"
                      >
                        <span
                          className="w-11 h-11 sm:w-12 sm:h-12 rounded-full glossy-avatar text-[#14111A] flex items-center justify-center text-sm font-extrabold"
                          style={{ backgroundColor: pastel }}
                        >
                          {child.name.slice(0, 2)}
                        </span>
                        <span className="text-[11px] font-semibold truncate w-full text-center">
                          {child.name}
                        </span>
                        <span className="text-[9px] text-slate-500 dark:text-[#C9C3D0] truncate w-full text-center">
                          {formatRs(child.balance)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : (
              siblings.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F4F1F6]">
                    Send to family
                  </h2>
                  <div className="grid grid-cols-5 gap-1">
                    {siblings.map((sib, idx) => {
                      const pastel = ["#FF8A5C", "#A5A8FF", "#4FD1A1", "#FBC04A", "#F58CC0"][idx % 5];
                      return (
                        <button
                          key={sib.id}
                          onClick={() => {
                            setTargetChildId(sib.id);
                            setSendMode("child");
                            setShowSendMoney(true);
                          }}
                          className="flex flex-col items-center gap-1.5 py-1 text-slate-800 dark:text-[#F4F1F6] cursor-pointer min-w-0"
                        >
                          <span
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full glossy-avatar text-[#14111A] flex items-center justify-center text-sm font-extrabold"
                            style={{ backgroundColor: pastel }}
                          >
                            {sib.name === "Mom" ? "M" : sib.name.slice(0, 2)}
                          </span>
                          <span className="text-[11px] font-semibold truncate w-full text-center">
                            {sib.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )
            )}

            {/* Recent Activity */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F4F1F6]">
                  Recent activity
                </h2>
                <button
                  onClick={() => setActiveTab("history")}
                  className="text-xs font-bold text-[#ff5a1f] dark:text-[#FF8A5C] cursor-pointer"
                >
                  See all
                </button>
              </div>
              <TransactionList
                transactions={transactions.slice(0, 8)}
                currentUserId={profile.id}
                isAdmin={isAdmin}
              />
            </section>
          </>
        )}

        {/* KIDS ACCOUNTS TAB (Mom Only) */}
        {activeTab === "kids" && isAdmin && (
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Children&apos;s Accounts
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tap any child to inspect their balance and every spend.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {children.map((child) => {
                const isSelected = selectedChildId === child.id;
                return (
                  <div
                    key={child.id}
                    onClick={() =>
                      setSelectedChildId(isSelected ? null : child.id)
                    }
                    className={`bg-white dark:bg-[#16131c] rounded-2xl p-3 border transition cursor-pointer ${
                      isSelected
                        ? "border-[#ff5a1f] ring-2 ring-[#ff5a1f]/15"
                        : "border-slate-100 dark:border-white/10 hover:border-slate-200 dark:hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-xs shrink-0"
                          style={{ backgroundColor: child.avatar_color }}
                        >
                          {child.name[0]}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {child.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {child.email}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[10px] text-slate-400">Balance</p>
                        <p className="text-sm font-bold text-[#00a86b]">
                          {formatRs(child.balance)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedChild && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    {selectedChild.name}&apos;s Transactions
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() =>
                        setResetTarget({
                          id: selectedChild.id,
                          name: selectedChild.name,
                        })
                      }
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      Reset Password
                    </button>
                    {isMom && (
                      <button
                        onClick={() => {
                          setTargetChildId(selectedChild.id);
                          setSendMode("child");
                          setShowSendMoney(true);
                        }}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#ff5a1f] text-white cursor-pointer"
                      >
                        + Send to {selectedChild.name}
                      </button>
                    )}
                  </div>
                </div>
                <TransactionList
                  transactions={childTransactions}
                  currentUserId={selectedChild.id}
                  isAdmin={true}
                  emptyText={`${selectedChild.name} has no transactions yet.`}
                />
              </div>
            )}
          </section>
        )}

        {/* MONTHLY BUDGET SCHEDULE TAB (Mom & Dad) */}
        {activeTab === "budget" && isAdmin && (
          <section className="space-y-4">
            {/* Two Sub-Tab Switcher: This Month Budget / Default Items */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 dark:bg-white/10 rounded-2xl">
              <button
                type="button"
                onClick={() => setBudgetSubTab("monthly")}
                className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  budgetSubTab === "monthly"
                    ? "bg-white dark:bg-[#1C1822] text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-[#C4BECA]"
                }`}
              >
                This Month Budget
              </button>
              <button
                type="button"
                onClick={() => setBudgetSubTab("defaults")}
                className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  budgetSubTab === "defaults"
                    ? "bg-white dark:bg-[#1C1822] text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-[#C4BECA]"
                }`}
              >
                Default Items
              </button>
            </div>

            {/* SUB-TAB 1: This Month's Budget Checklist */}
            {budgetSubTab === "monthly" && (
              <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    This Month&apos;s Budget
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatMonthLabel(currentMonthKey)} •{" "}
                    {isMom
                      ? "Track done & left (no transfer)"
                      : "Read-only view"}
                  </p>
                </div>
                {isMom && (
                  <button
                    onClick={() => setShowAddChecklist(true)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#00a86b] hover:bg-[#008f54] text-white text-[11px] font-semibold cursor-pointer shadow-xs shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Item
                  </button>
                )}
              </div>

              {/* Totals Summary: Total / Executed / Left */}
              {(() => {
                const totalBudget = monthlyChecklist.reduce(
                  (sum, item) => sum + Number(item.amount),
                  0
                );
                const executedBudget = monthlyChecklist
                  .filter((item) => item.last_sent_month === currentMonthKey)
                  .reduce((sum, item) => sum + Number(item.amount), 0);
                const leftBudget = totalBudget - executedBudget;
                return (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-white dark:bg-[#16131c] rounded-2xl p-2.5 border border-slate-100 dark:border-white/10">
                      <p className="text-[10px] text-slate-400 font-medium">
                        Total
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate mt-0.5">
                        {formatRs(totalBudget)}
                      </p>
                    </div>
                    <div className="bg-white dark:bg-[#16131c] rounded-2xl p-2.5 border border-slate-100 dark:border-white/10">
                      <p className="text-[10px] text-slate-400 font-medium">
                        Executed
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-[#00a86b] truncate mt-0.5">
                        {formatRs(executedBudget)}
                      </p>
                    </div>
                    <div className="bg-white dark:bg-[#16131c] rounded-2xl p-2.5 border border-slate-100 dark:border-white/10">
                      <p className="text-[10px] text-slate-400 font-medium">
                        Left
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-[#ff5a1f] truncate mt-0.5">
                        {formatRs(leftBudget)}
                      </p>
                    </div>
                  </div>
                );
              })()}

              {monthlyChecklist.length === 0 ? (
                <div className="glass-panel rounded-2xl p-5 text-center space-y-1">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    No items in this month&apos;s checklist
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {isMom
                      ? "Add bills, groceries, or fees to tick off as done without touching your wallet."
                      : "Mom has not added any items to this month's budget yet."}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {monthlyChecklist.map((item) => {
                    const isDone = item.last_sent_month === currentMonthKey;
                    return (
                      <div
                        key={item.id}
                        className={`bg-white dark:bg-[#16131c] rounded-2xl p-3 border transition flex items-center justify-between gap-2.5 ${
                          isDone
                            ? "border-emerald-200/70 dark:border-emerald-500/30 opacity-80"
                            : "border-slate-100 dark:border-white/10"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={!isMom}
                          onClick={() => isMom && handleToggleChecklist(item)}
                          className={`flex items-center gap-2.5 min-w-0 flex-1 text-left ${
                            isMom ? "cursor-pointer" : "cursor-default"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                              isDone
                                ? "bg-[#00a86b] border-[#00a86b] text-white"
                                : "border-slate-300 dark:border-white/25"
                            }`}
                          >
                            {isDone && <CheckCircle2 className="w-3.5 h-3.5" />}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-bold truncate ${
                                isDone
                                  ? "line-through text-slate-400"
                                  : "text-slate-900 dark:text-white"
                              }`}
                            >
                              {item.title}
                            </p>
                            {item.purpose && (
                              <p className="text-[10px] text-slate-400 truncate">
                                {item.purpose}
                              </p>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-xs font-extrabold ${
                              isDone
                                ? "text-[#00a86b]"
                                : "text-slate-900 dark:text-white"
                            }`}
                          >
                            {formatRs(item.amount)}
                          </span>
                          {isMom && (
                            <button
                              type="button"
                              onClick={() => handleDeleteChecklist(item.id)}
                              className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition cursor-pointer"
                              title="Delete item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            )}

            {/* SUB-TAB 2: Default Items (Scheduled Auto-Send) */}
            {budgetSubTab === "defaults" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Default Items
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatMonthLabel(currentMonthKey)} • Deducts from wallet when sent.
                    </p>
                  </div>
              {isMom && (
                <button
                  onClick={() => setShowAddBudget(true)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#ff5a1f] hover:bg-[#e04810] text-white text-[11px] font-semibold cursor-pointer shadow-xs shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Default
                </button>
              )}
            </div>

            {budgetItems.length === 0 ? (
              <div className="glass-panel rounded-2xl p-6 text-center space-y-1.5">
                <CalendarCheck className="w-7 h-7 text-slate-300 dark:text-slate-500 mx-auto" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  No scheduled budget items yet
                </p>
                <p className="text-[11px] text-slate-400">
                  Add defaults like House Rent (Rs. 60,000) to auto-send with
                  one tap.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {budgetItems.map((item) => {
                  const sentThisMonth =
                    item.last_sent_month === currentMonthKey;
                  return (
                    <div
                      key={item.id}
                      className="bg-white dark:bg-[#16131c] rounded-2xl p-3 border border-slate-100 dark:border-white/10 flex flex-col min-[380px]:flex-row min-[380px]:items-center justify-between gap-2.5 shadow-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {item.title}
                          </h3>
                          {sentThisMonth && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-[#00a86b]">
                              <CheckCircle2 className="w-3 h-3" />
                              Sent
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          To: <span className="font-medium">{item.recipient_name}</span> •{" "}
                          {item.purpose}
                        </p>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                          {formatRs(item.amount)}
                        </p>
                      </div>

                      {isMom && (
                        <div className="flex items-center gap-1.5 shrink-0 self-end min-[380px]:self-center">
                          {!sentThisMonth && (
                            <button
                              disabled={submitting}
                              onClick={() => handleExecuteBudget(item)}
                              className="px-3 py-1.5 rounded-xl bg-[#00a86b] hover:bg-[#008f54] disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              Send
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteBudget(item.id)}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition cursor-pointer"
                            title="Remove budget item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
              </div>
            )}
          </section>
        )}

        {/* HISTORY TAB */}
        {activeTab === "history" && (
          <section className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Transaction History
              </h2>
              {isAdmin && (
                <select
                  value={txFilter}
                  onChange={(e) => setTxFilter(e.target.value)}
                  className="text-[11px] font-medium bg-white dark:bg-[#16131c] text-slate-900 dark:text-white border border-slate-200 dark:border-white/15 rounded-xl px-2.5 py-1.5 focus:outline-none"
                >
                  <option value="all">All Transactions</option>
                  <option value="fund_in">Funds Added</option>
                  <option value="transfer">Sent to Kids</option>
                  <option value="external_spend">Grocery / External</option>
                  <option value="child_spend">Kids Spends</option>
                  <option value="budget_send">Monthly Budget</option>
                </select>
              )}
            </div>
            <TransactionList
              transactions={filteredTransactions}
              currentUserId={profile.id}
              isAdmin={isAdmin}
            />
          </section>
        )}
      </main>

      {/* Floating Pill Bottom Navigation Bar */}
      <nav className="fixed bottom-10 inset-x-10 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-64 z-20 bg-white dark:bg-[#1C1822] border border-slate-200 dark:border-white/15 shadow-xl rounded-full p-1">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTab("home")}
            className={`flex-1 h-8 rounded-full text-[11px] transition cursor-pointer flex items-center justify-center ${
              activeTab === "home"
                ? "bg-[#FF8A5C]/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35)] text-[#e04810] dark:text-[#FFA580] font-extrabold"
                : "text-slate-500 dark:text-[#C4BECA] font-semibold"
            }`}
          >
            Home
          </button>

          {isAdmin && (
            <>
              <button
                onClick={() => setActiveTab("kids")}
                className={`flex-1 h-8 rounded-full text-[11px] transition cursor-pointer flex items-center justify-center ${
                  activeTab === "kids"
                    ? "bg-[#FF8A5C]/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35)] text-[#e04810] dark:text-[#FFA580] font-extrabold"
                    : "text-slate-500 dark:text-[#C4BECA] font-semibold"
                }`}
              >
                Kids
              </button>
              <button
                onClick={() => setActiveTab("budget")}
                className={`flex-1 h-8 rounded-full text-[11px] transition cursor-pointer flex items-center justify-center ${
                  activeTab === "budget"
                    ? "bg-[#FF8A5C]/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35)] text-[#e04810] dark:text-[#FFA580] font-extrabold"
                    : "text-slate-500 dark:text-[#C4BECA] font-semibold"
                }`}
              >
                Budget
              </button>
            </>
          )}

          <button
            onClick={() => setActiveTab("history")}
            className={`flex-1 h-8 rounded-full text-[11px] transition cursor-pointer flex items-center justify-center ${
              activeTab === "history"
                ? "bg-[#FF8A5C]/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35)] text-[#e04810] dark:text-[#FFA580] font-extrabold"
                : "text-slate-500 dark:text-[#C4BECA] font-semibold"
            }`}
          >
            History
          </button>
        </div>
      </nav>

      {/* MODAL: Mom Add Funds */}
      {showAddFunds && (
        <Modal title="Add Funds to Wallet" onClose={() => setShowAddFunds(false)}>
          <form onSubmit={handleAddFunds} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1">
                Amount (Rs.)
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={fundAmount}
                onChange={(e) => setFundAmount(e.target.value)}
                placeholder="e.g. 100000"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:border-[#ff5a1f]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1">
                Source / Note
              </label>
              <input
                type="text"
                value={fundNote}
                onChange={(e) => setFundNote(e.target.value)}
                placeholder="e.g. Monthly house budget received"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:border-[#ff5a1f]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-[#00a86b] hover:bg-[#008f54] text-white font-bold text-sm cursor-pointer"
            >
              {submitting ? "Adding..." : "Add Funds"}
            </button>
          </form>
        </Modal>
      )}

      {/* MODAL: Send / Transfer Money (Onboarding Step-by-Step Flow) */}
      {showSendMoney && (
        <SendMoneyModal
          userId={profile.id}
          isAdmin={isAdmin}
          senderName={profile.name}
          senderBalance={Number(profile.balance)}
          recipients={isAdmin ? children : siblings}
          transactions={transactions}
          initialMode={sendMode}
          initialRecipientId={targetChildId}
          onClose={() => setShowSendMoney(false)}
          onSuccess={loadDashboard}
        />
      )}

      {/* MODAL: Add Monthly Budget Default */}
      {showAddBudget && (
        <Modal
          title="Add Monthly Budget Default"
          onClose={() => setShowAddBudget(false)}
        >
          <form onSubmit={handleCreateBudget} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                Item Title
              </label>
              <input
                type="text"
                required
                value={budgetTitle}
                onChange={(e) => setBudgetTitle(e.target.value)}
                placeholder="e.g. House Rent"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E0C11] text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#ff5a1f]"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                Send To (Optional Child)
              </label>
              <select
                value={budgetChildId}
                onChange={(e) => setBudgetChildId(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/15 text-sm bg-white dark:bg-[#0E0C11] text-slate-900 dark:text-white focus:outline-none focus:border-[#ff5a1f]"
              >
                <option value="" className="bg-white dark:bg-[#16131c]">
                  External Recipient (e.g. Landlord)
                </option>
                {children.map((c) => (
                  <option
                    key={c.id}
                    value={c.id}
                    className="bg-white dark:bg-[#16131c]"
                  >
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {!budgetChildId && (
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                  Recipient Name
                </label>
                <input
                  type="text"
                  required
                  value={budgetRecipient}
                  onChange={(e) => setBudgetRecipient(e.target.value)}
                  placeholder="e.g. Landlord / K-Electric"
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E0C11] text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#ff5a1f]"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                Purpose
              </label>
              <input
                type="text"
                required
                value={budgetPurpose}
                onChange={(e) => setBudgetPurpose(e.target.value)}
                placeholder="e.g. Monthly house rent"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E0C11] text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#ff5a1f]"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1">
                Default Amount (Rs.)
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={budgetAmount}
                onChange={(e) => setBudgetAmount(e.target.value)}
                placeholder="e.g. 60000"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:border-[#ff5a1f]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-[#ff5a1f] hover:bg-[#e04810] text-white font-bold text-sm cursor-pointer"
            >
              {submitting ? "Saving..." : "Save to Monthly Schedule"}
            </button>
          </form>
        </Modal>
      )}

      {/* MODAL: Add This Month's Budget Checklist Item (Mom Only) */}
      {showAddChecklist && (
        <Modal
          title="Add to This Month's Budget"
          onClose={() => setShowAddChecklist(false)}
        >
          <form onSubmit={handleAddChecklist} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                Item Name
              </label>
              <input
                type="text"
                required
                value={checklistTitle}
                onChange={(e) => setChecklistTitle(e.target.value)}
                placeholder="e.g. Electricity Bill / School Fee"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E0C11] text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#00a86b]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                Amount (Rs.)
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={checklistAmount}
                onChange={(e) => setChecklistAmount(e.target.value)}
                placeholder="e.g. 15000"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E0C11] text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#00a86b]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block mb-1">
                Note (Optional)
              </label>
              <input
                type="text"
                value={checklistNote}
                onChange={(e) => setChecklistNote(e.target.value)}
                placeholder="e.g. Due on 10th"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E0C11] text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#00a86b]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-[#00a86b] hover:bg-[#008f54] text-white font-bold text-sm cursor-pointer"
            >
              {submitting ? "Adding..." : "Add to Budget Checklist"}
            </button>
          </form>
        </Modal>
      )}

      {/* MODAL: Reset Password */}
      {resetTarget && (
        <Modal
          title={`Reset Password — ${resetTarget.name}`}
          onClose={() => {
            setResetTarget(null);
            setNewPassword("");
            setConfirmPassword("");
          }}
        >
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1">
                New Password (min 6 characters)
              </label>
              <input
                type="password"
                minLength={6}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:border-[#ff5a1f]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                minLength={6}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:border-[#ff5a1f]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-[#ff5a1f] hover:bg-[#e04810] text-white font-bold text-sm cursor-pointer"
            >
              {submitting ? "Updating..." : "Update Password"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-[#16131c] dark:text-slate-100 w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto border border-transparent dark:border-white/10">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate pr-2">
            {title}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
