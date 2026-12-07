export type UserRole = 'customer' | 'admin';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  isActive?: boolean;
  createdAt?: string;
}

export interface Account {
  id: string;
  userId: string;
  accountNumber: string;
  accountType: 'checking' | 'savings';
  balance: number;
  currency: string;
  status: 'active' | 'frozen' | 'closed';
  createdAt: string;
  ownerEmail?: string;
  ownerName?: string;
}

export interface Transaction {
  id: string;
  idempotencyKey?: string;
  fromAccountId: string | null;
  toAccountId: string | null;
  fromAccountNumber?: string | null;
  toAccountNumber?: string | null;
  type: 'deposit' | 'withdrawal' | 'transfer';
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'flagged' | 'failed' | 'blocked';
  description: string;
  fraudScore: number;
  createdAt: string;
}

export interface Payment {
  id: string;
  accountId: string;
  accountNumber?: string;
  billerName: string;
  billerReference: string;
  amount: number;
  currency: string;
  status: string;
  fraudStatus: string;
  createdAt: string;
}

export interface FraudAlert {
  id: string;
  transactionId: string | null;
  paymentId: string | null;
  userId: string;
  userEmail: string;
  userName: string;
  accountNumber: string | null;
  amount: number;
  riskScore: number;
  reasons: string[];
  status: 'open' | 'approved' | 'blocked';
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  channel: string;
  event_type: string;
  subject: string;
  body: string;
  status: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminSummary {
  usersCount: number;
  accountsCount: number;
  totalBalance: number;
  transactionsCount: number;
  paymentsCount: number;
  openFraudAlerts: number;
}

export interface AdminUser extends User {
  accountCount: number;
  totalBalance: number;
}
