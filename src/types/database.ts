export type UserRole = "admin" | "child";

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  balance: number;
  avatar_color: string;
  created_at: string;
}

export type TransactionType =
  | "fund_in"
  | "transfer"
  | "external_spend"
  | "child_spend"
  | "budget_send";

export interface Transaction {
  id: string;
  type: TransactionType;
  sender_id: string | null;
  receiver_id: string | null;
  recipient_name: string | null;
  amount: number;
  purpose: string;
  location: string | null;
  created_at: string;
  sender?: { name: string; role?: UserRole } | null;
  receiver?: { name: string; role?: UserRole } | null;
}

export interface BudgetItem {
  id: string;
  created_by: string;
  title: string;
  recipient_name: string;
  recipient_child_id: string | null;
  amount: number;
  purpose: string;
  last_sent_month: string | null;
  last_sent_at: string | null;
  created_at: string;
}
