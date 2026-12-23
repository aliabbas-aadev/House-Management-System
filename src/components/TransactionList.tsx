"use client";

import { Transaction } from "@/types/database";
import { formatDateTime, formatRs } from "@/lib/format";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarCheck,
  MapPin,
  ShoppingBag,
  Store,
} from "lucide-react";

interface TransactionListProps {
  transactions: Transaction[];
  currentUserId: string;
  isAdmin: boolean;
  emptyText?: string;
}

export function TransactionList({
  transactions,
  currentUserId,
  isAdmin,
  emptyText = "No transactions yet.",
}: TransactionListProps) {
  if (transactions.length === 0) {
    return (
      <div className="glass-panel rounded-[28px] px-5 py-7 text-center">
        <strong className="text-sm font-bold text-slate-900 dark:text-[#F4F1F6]">
          No transactions yet
        </strong>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-[#C9C3D0]">
          {emptyText === "No transactions yet."
            ? "Send money to family or transfer to a recipient to get started."
            : emptyText}
        </p>
      </div>
    );
  }

  return (
    <div className="glass-panel rounded-[28px] divide-y divide-slate-200/70 dark:divide-white/10 overflow-hidden">
      {transactions.map((tx) => {
        const isIncoming =
          tx.type === "fund_in" ||
          (tx.type === "transfer" && tx.receiver_id === currentUserId) ||
          (tx.type === "budget_send" && tx.receiver_id === currentUserId);

        let title = tx.recipient_name || "Transaction";
        let subtitle = tx.purpose;
        let badge = "Transfer";
        let icon = <ArrowUpRight className="w-4 h-4 text-[#ff5a1f]" />;
        let iconBg = "bg-orange-50";

        if (tx.type === "fund_in") {
          title = "Funds Added";
          badge = "Deposit";
          icon = <ArrowDownLeft className="w-4 h-4 text-[#00a86b]" />;
          iconBg = "bg-emerald-50";
        } else if (tx.type === "transfer") {
          if (tx.receiver_id === currentUserId) {
            title = `From ${tx.sender?.name || "Mom"}`;
            badge = "Received";
            icon = <ArrowDownLeft className="w-4 h-4 text-[#00a86b]" />;
            iconBg = "bg-emerald-50";
          } else if (isAdmin && tx.sender_id !== currentUserId) {
            title = `${tx.sender?.name || "Member"} → ${tx.receiver?.name || tx.recipient_name}`;
            badge = tx.sender?.role === "admin" ? "Family" : "Sibling";
          } else {
            title = `Sent to ${tx.receiver?.name || tx.recipient_name}`;
            badge = "Family";
          }
        } else if (tx.type === "external_spend") {
          const isChildSender = tx.sender?.role === "child";
          const who =
            isAdmin && tx.sender_id !== currentUserId && tx.sender?.name
              ? `${tx.sender.name} → `
              : "";
          title = `${who}${tx.recipient_name || "External Payment"}`;
          badge = isChildSender
            ? "Child Spend"
            : isAdmin && tx.sender_id !== currentUserId
            ? "Household"
            : "Spend / External";
          icon = <Store className="w-4 h-4 text-[#ff5a1f]" />;
        } else if (tx.type === "child_spend") {
          const who = isAdmin && tx.sender?.name ? `${tx.sender.name} • ` : "";
          title = `${who}${tx.location || tx.recipient_name || "Spend"}`;
          badge = "Child Spend";
          icon = <ShoppingBag className="w-4 h-4 text-rose-600" />;
          iconBg = "bg-rose-50";
        } else if (tx.type === "budget_send") {
          title = tx.recipient_name || "Scheduled Budget";
          badge = "Monthly Budget";
          icon = <CalendarCheck className="w-4 h-4 text-indigo-600" />;
          iconBg = "bg-indigo-50";
        }

        return (
          <div
            key={tx.id}
            className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/60 dark:hover:bg-white/5 transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-xl ${iconBg} flex items-center justify-center shrink-0`}
              >
                {icon}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-[130px] sm:max-w-none">
                    {title}
                  </p>
                  <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 shrink-0">
                    {badge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {subtitle}
                  {tx.location && tx.type === "child_spend" ? (
                    <span className="inline-flex items-center gap-0.5 ml-1 text-slate-400">
                      <MapPin className="w-2.5 h-2.5 inline" />
                      {tx.location}
                    </span>
                  ) : null}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {formatDateTime(tx.created_at)}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <p
                className={`text-xs font-bold ${
                  isIncoming
                    ? "text-[#00a86b]"
                    : "text-slate-900 dark:text-white"
                }`}
              >
                {isIncoming ? "+" : "-"}
                {formatRs(tx.amount)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
