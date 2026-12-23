"use client";

import { useEffect, useMemo, useState } from "react";
import { formatRs } from "@/lib/format";
import { Profile, Transaction } from "@/types/database";
import {
  ArrowLeft,
  CheckCircle2,
  Delete,
  Plus,
  Send,
  ShieldCheck,
  Store,
  UserPlus,
  X,
} from "lucide-react";

export interface RecipientOption {
  id: string;
  name: string;
  role: string;
  avatar_color: string;
  balance?: number;
}

interface SavedRecipient {
  id: string;
  name: string;
  business: string;
  defaultPurpose: string;
}

interface SendMoneyModalProps {
  userId: string;
  isAdmin: boolean;
  senderName: string;
  senderBalance: number;
  recipients: RecipientOption[];
  transactions: Transaction[];
  initialMode: "child" | "external";
  initialRecipientId: string;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

export function SendMoneyModal({
  userId,
  isAdmin,
  senderName,
  senderBalance,
  recipients,
  transactions,
  initialMode,
  initialRecipientId,
  onClose,
  onSuccess,
}: SendMoneyModalProps) {
  const storageKey = `housepay_saved_recipients_${userId}`;

  // Step flow: choose -> add_recipient -> amount -> confirm -> receipt
  const [step, setStep] = useState<
    "choose" | "add_recipient" | "amount" | "confirm" | "receipt"
  >(() => (initialRecipientId && initialMode === "child" ? "amount" : "choose"));

  const [savedExternals, setSavedExternals] = useState<SavedRecipient[]>([]);

  // Load saved recipients from localStorage + merge with past external_spend transactions
  useEffect(() => {
    let localList: SavedRecipient[] = [];
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) localList = JSON.parse(raw);
    } catch {
      localList = [];
    }

    const byName = new Map<string, SavedRecipient>();
    for (const item of localList) {
      byName.set(item.name.toLowerCase(), item);
    }
    for (const tx of transactions) {
      if (
        tx.type === "external_spend" &&
        tx.sender_id === userId &&
        tx.recipient_name
      ) {
        const key = tx.recipient_name.toLowerCase();
        if (!byName.has(key)) {
          byName.set(key, {
            id: `tx_${tx.recipient_name}`,
            name: tx.recipient_name,
            business: "Saved Recipient",
            defaultPurpose: tx.purpose || "",
          });
        }
      }
    }
    setSavedExternals(Array.from(byName.values()));
  }, [storageKey, transactions, userId]);

  // Selected recipient state
  const [transferType, setTransferType] = useState<"family" | "external">(
    initialMode === "external" ? "external" : "family"
  );
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>(
    initialRecipientId || recipients[0]?.id || ""
  );
  const [selectedExternal, setSelectedExternal] =
    useState<SavedRecipient | null>(null);

  // Add new recipient form state
  const [newName, setNewName] = useState("");
  const [newBusiness, setNewBusiness] = useState("");
  const [newDefaultPurpose, setNewDefaultPurpose] = useState("");

  // Amount & confirm state
  const [amountStr, setAmountStr] = useState("");
  const [purpose, setPurpose] = useState("");
  const [sendTime, setSendTime] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const selectedFamily = useMemo(
    () => recipients.find((r) => r.id === selectedFamilyId) || null,
    [recipients, selectedFamilyId]
  );

  const recipientDisplay =
    transferType === "family"
      ? selectedFamily?.name || "Recipient"
      : selectedExternal?.name || "Recipient";

  const recipientSubtext =
    transferType === "family"
      ? selectedFamily?.role === "admin"
        ? "Mom • Admin Wallet"
        : "Family Wallet"
      : selectedExternal?.business || "External Recipient";

  const numericAmount = Number(amountStr) || 0;
  const insufficient = numericAmount > senderBalance;

  function handleSelectFamily(r: RecipientOption) {
    setTransferType("family");
    setSelectedFamilyId(r.id);
    setPurpose("");
    setError("");
    setStep("amount");
  }

  function handleSelectExternal(ext: SavedRecipient) {
    setTransferType("external");
    setSelectedExternal(ext);
    setPurpose(ext.defaultPurpose || "");
    setError("");
    setStep("amount");
  }

  function handleSaveNewRecipient(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newDefaultPurpose.trim()) return;

    const entry: SavedRecipient = {
      id: `ext_${Date.now()}`,
      name: newName.trim(),
      business: newBusiness.trim() || "Personal / Shop",
      defaultPurpose: newDefaultPurpose.trim(),
    };

    const updated = [
      entry,
      ...savedExternals.filter(
        (x) => x.name.toLowerCase() !== entry.name.toLowerCase()
      ),
    ];
    setSavedExternals(updated);
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      // ignore storage quota
    }

    setNewName("");
    setNewBusiness("");
    setNewDefaultPurpose("");
    handleSelectExternal(entry);
  }

  function handleKeyPress(key: string) {
    setError("");
    if (key === "back") {
      setAmountStr((prev) => prev.slice(0, -1));
      return;
    }
    if (!key) return;
    setAmountStr((prev) => {
      if (prev === "0") return key;
      if (prev.length >= 8) return prev;
      return prev + key;
    });
  }

  function handleAmountNext() {
    if (numericAmount <= 0) {
      setError("Enter an amount greater than Rs. 0");
      return;
    }
    if (insufficient) {
      setError("Insufficient balance in your wallet");
      return;
    }
    setError("");
    setIdempotencyKey(
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
    setStep("confirm");
  }

  async function handleConfirmSend(e: React.FormEvent) {
    e.preventDefault();
    if (!purpose.trim()) {
      setError("Please enter a purpose");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: transferType === "family" ? "child" : "external",
          childId: selectedFamilyId,
          recipientName: selectedExternal?.name || "",
          amount: numericAmount,
          purpose: purpose.trim(),
          idempotencyKey,
          spentAt:
            !isAdmin && sendTime ? new Date(sendTime).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Transfer failed");
        setSubmitting(false);
        return;
      }
      await onSuccess();
      setStep("receipt");
    } catch {
      setError("Network error while sending money");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 w-full h-[100dvh] bg-white dark:bg-[#0c0a10] text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden">
      <div className="w-full max-w-md mx-auto h-full flex flex-col overflow-hidden">
        {/* STEP 1: CHOOSE RECIPIENT */}
        {step === "choose" && (
          <>
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Choose Recipient
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {/* Add New Recipient CTA */}
              <button
                type="button"
                onClick={() => setStep("add_recipient")}
                className="w-full p-3 rounded-2xl border border-dashed border-[#ff5a1f] bg-orange-50/50 dark:bg-[#ff5a1f]/10 hover:bg-orange-50 dark:hover:bg-[#ff5a1f]/15 flex items-center justify-between transition cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#ff5a1f] text-white flex items-center justify-center">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Add New Recipient
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Save name, business & purpose for next time
                    </p>
                  </div>
                </div>
                <Plus className="w-4 h-4 text-[#ff5a1f]" />
              </button>

              {/* Family / Siblings */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  {isAdmin ? "Children" : "Siblings & Family"}
                </p>
                <div className="space-y-1.5">
                  {recipients.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => handleSelectFamily(r)}
                      className="w-full p-2.5 rounded-2xl border border-slate-100 dark:border-white/10 bg-white dark:bg-[#16131c] hover:border-[#ff5a1f]/40 hover:bg-slate-50/80 dark:hover:bg-white/5 flex items-center justify-between transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0"
                          style={{ backgroundColor: r.avatar_color }}
                        >
                          {r.name[0]}
                        </div>
                        <div className="text-left min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {r.name}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {r.role === "admin" ? "Mom • Admin" : "Family Wallet"}
                          </p>
                        </div>
                      </div>
                      {isAdmin && "balance" in r && (
                        <span className="text-[11px] font-semibold text-[#00a86b] shrink-0">
                          {formatRs((r as Profile).balance ?? 0)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Saved External Recipients */}
              {savedExternals.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Saved Recipients
                  </p>
                  <div className="space-y-1.5">
                    {savedExternals.map((ext) => (
                      <button
                        key={ext.id}
                        type="button"
                        onClick={() => handleSelectExternal(ext)}
                        className="w-full p-2.5 rounded-2xl border border-slate-100 dark:border-white/10 bg-white dark:bg-[#16131c] hover:border-[#ff5a1f]/40 hover:bg-slate-50/80 dark:hover:bg-white/5 flex items-center justify-between transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-slate-900 dark:bg-white/15 text-white flex items-center justify-center shrink-0">
                            <Store className="w-4 h-4" />
                          </div>
                          <div className="text-left min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {ext.name}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {ext.business} • {ext.defaultPurpose}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* STEP 1B: ADD NEW RECIPIENT (SAVED FOR NEXT TIME) */}
        {step === "add_recipient" && (
          <>
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep("choose")}
                  className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Add Recipient
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveNewRecipient}
              className="p-4 space-y-3.5 overflow-y-auto flex-1"
            >
              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  Recipient Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Muhammad Dilshad / School Canteen"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#16131c] text-xs focus:outline-none focus:border-[#ff5a1f]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  Business / Type
                </label>
                <input
                  type="text"
                  value={newBusiness}
                  onChange={(e) => setNewBusiness(e.target.value)}
                  placeholder="e.g. Grocery, Bookshop, Ride, Friend"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#16131c] text-xs focus:outline-none focus:border-[#ff5a1f]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  Default Purpose
                </label>
                <input
                  type="text"
                  required
                  value={newDefaultPurpose}
                  onChange={(e) => setNewDefaultPurpose(e.target.value)}
                  placeholder="e.g. Lunch / Daily Milk / Books"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#16131c] text-xs focus:outline-none focus:border-[#ff5a1f]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#ff5a1f] hover:bg-[#e04810] text-white font-bold text-xs cursor-pointer"
              >
                Save & Continue
              </button>
            </form>
          </>
        )}

        {/* STEP 2: ENTER AMOUNT (FULL-SCREEN KEYPAD) */}
        {step === "amount" && (
          <div className="bg-slate-50 dark:bg-[#120e16] text-slate-900 dark:text-white flex flex-col flex-1 justify-between">
            <div>
              <div className="px-4 py-3.5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep("choose")}
                  className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-white/10 text-slate-500 dark:text-white/70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <h2 className="px-4 text-lg font-bold tracking-tight">
                Enter Amount
              </h2>
            </div>

            {/* Recipient + Big Rs. Display */}
            <div className="px-4 py-4 flex flex-col items-center text-center">
              <div className="flex items-center gap-2.5 mb-4">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0 ring-2 ring-slate-200 dark:ring-white/20"
                  style={{
                    backgroundColor:
                      transferType === "family"
                        ? selectedFamily?.avatar_color || "#00a86b"
                        : "#00a86b",
                  }}
                >
                  {recipientDisplay[0]?.toUpperCase() || "R"}
                </div>
                <div className="text-left">
                  <p className="text-xs font-bold leading-tight">
                    {recipientDisplay}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-white/60 leading-tight">
                    {recipientSubtext}
                  </p>
                </div>
              </div>

              <div className="flex items-baseline justify-center gap-1.5">
                <span className="text-3xl font-extrabold">Rs.</span>
                <span
                  className={`text-4xl font-extrabold tracking-tight ${
                    numericAmount === 0
                      ? "text-slate-300 dark:text-white/40"
                      : "text-slate-900 dark:text-white"
                  }`}
                >
                  {numericAmount > 0 ? numericAmount.toLocaleString("en-PK") : "0"}
                </span>
              </div>

              <p className="text-xs mt-2">
                <span className="text-[#7c3aed] dark:text-[#8b5cf6] font-semibold">
                  My Wallet
                </span>{" "}
                <span
                  className={
                    insufficient
                      ? "text-red-500 font-semibold"
                      : "text-slate-600 dark:text-white/80"
                  }
                >
                  {formatRs(senderBalance)}
                </span>
              </p>

              {error && (
                <p className="text-[11px] text-red-500 mt-2">{error}</p>
              )}
            </div>

            {/* Next Button + Numeric Keypad */}
            <div className="px-4 pb-6 space-y-3">
              <button
                type="button"
                disabled={numericAmount <= 0 || insufficient}
                onClick={handleAmountNext}
                className="w-full py-3 rounded-xl font-bold text-xs transition cursor-pointer disabled:bg-slate-200 dark:disabled:bg-white/25 disabled:text-slate-400 dark:disabled:text-white/50 bg-[#00a86b] hover:bg-[#008f54] text-white"
              >
                Next
              </button>

              <div className="grid grid-cols-3 gap-y-1 pt-1">
                {KEYPAD_KEYS.map((k, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={!k}
                    onClick={() => handleKeyPress(k)}
                    className="h-12 flex items-center justify-center text-lg font-medium hover:bg-slate-200/70 dark:hover:bg-white/10 rounded-xl transition cursor-pointer disabled:pointer-events-none"
                  >
                    {k === "back" ? <Delete className="w-5 h-5" /> : k}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: PURPOSE, TIME & CONFIRM */}
        {step === "confirm" && (
          <>
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep("amount")}
                  className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Confirm Transfer
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmSend}
              className="p-4 space-y-3.5 overflow-y-auto flex-1"
            >
              <div className="bg-slate-50 dark:bg-[#16131c] rounded-2xl p-3.5 border border-slate-100 dark:border-white/10 text-center space-y-1">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sending to{" "}
                  <span className="font-bold text-slate-800 dark:text-white">
                    {recipientDisplay}
                  </span>
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                  {formatRs(numericAmount)}
                </p>
                <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#00a86b] bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  <ShieldCheck className="w-3 h-3" />
                  Fee: Rs. 0
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 px-3 py-2 text-[11px] text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                  Purpose
                </label>
                <input
                  type="text"
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="What is this for?"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#16131c] text-xs focus:outline-none focus:border-[#ff5a1f]"
                />
              </div>

              {!isAdmin && (
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={sendTime}
                    onChange={(e) => setSendTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#16131c] text-xs focus:outline-none focus:border-[#ff5a1f]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#00a86b] hover:bg-[#008f54] disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting
                  ? "Sending..."
                  : `Send ${formatRs(numericAmount)}`}
              </button>
            </form>
          </>
        )}

        {/* STEP 4: RECEIPT */}
        {step === "receipt" && (
          <div className="p-5 text-center space-y-4 my-auto">
            <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-[#00a86b] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#00a86b]">
                Money Sent!
              </p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                {formatRs(numericAmount)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Transferred to{" "}
                <span className="font-semibold text-slate-800 dark:text-white">
                  {recipientDisplay}
                </span>
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-[#16131c] rounded-2xl p-3 text-left text-[11px] space-y-1.5 border border-slate-100 dark:border-white/10">
              <div className="flex justify-between">
                <span className="text-slate-400">From</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {senderName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Purpose</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {purpose}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Status</span>
                <span className="font-semibold text-[#00a86b]">Completed</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-[#ff5a1f] hover:bg-slate-800 dark:hover:bg-[#e04810] text-white font-bold text-xs cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
