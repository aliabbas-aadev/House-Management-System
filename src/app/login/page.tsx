"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Lock, User, Wallet, ArrowRight } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const trimmed = identifier.trim().toLowerCase();
    const email = trimmed.includes("@") ? trimmed : `${trimmed}@example.com`;

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      setError("Invalid username/email or password.");
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#f4f6f9] dark:bg-[#0c0a10] px-3 py-6">
      <div className="w-full max-w-sm">
        <div className="flex justify-end mb-2">
          <ThemeToggle />
        </div>
        <div className="nayapay-gradient rounded-2xl p-4 text-white shadow-md mb-4">
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">HousePay</h1>
              <p className="text-white/85 text-[11px]">Family Expense & Wallet</p>
            </div>
          </div>
          <p className="text-xs text-white/90">
            Sign in with your family account to manage allowances, daily
            groceries, and monthly budgets.
          </p>
        </div>

        <form
          onSubmit={handleLogin}
          className="bg-white dark:bg-[#16131c] rounded-2xl shadow-sm border border-slate-100 dark:border-white/10 p-4 space-y-3.5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Welcome back
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Private family portal — accounts are pre-configured by admin.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              Email
            </label>
            <div className="relative">
              <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter your email"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/60 dark:bg-white/5 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-[#ff5a1f]/30 focus:border-[#ff5a1f]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              Password
            </label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/60 dark:bg-white/5 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-[#ff5a1f]/30 focus:border-[#ff5a1f]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#ff5a1f] hover:bg-[#e04810] disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm"
          >
            {loading ? "Signing in..." : "Sign In"}
            {!loading && <ArrowRight className="w-3.5 h-3.5" />}
          </button>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => setShowForgotInfo(!showForgotInfo)}
              className="text-xs font-medium text-slate-500 hover:text-[#ff5a1f] cursor-pointer"
            >
              Forgot password?
            </button>
            {showForgotInfo && (
              <p className="mt-2 text-xs text-slate-500 bg-slate-50 rounded-2xl p-3 border border-slate-100">
                Ask Mom (Admin) to reset your password from her{" "}
                <span className="font-semibold text-slate-700">Kids</span> tab,
                or sign in and change it anytime using the key icon in the top
                bar.
              </p>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
