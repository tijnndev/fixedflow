export type Frequency = 'monthly' | 'quarterly' | 'yearly' | 'installments' | 'variable';

export type PaymentStatus = 'pending' | 'paid' | 'skipped';

export interface PaymentOccurrenceStatus {
  paymentId: string;
  date: string; // YYYY-MM-DD format
  status: PaymentStatus;
  markedAt?: string; // ISO timestamp when status was set
}

/**
 * Settings of a 'variable' payment: something you use up and buy again,
 * like fuel or supplements.
 */
export interface VariableSettings {
  unit: string; // e.g. 'L' or 'capsules'
  usePerDay?: number; // Known daily use. When missing, it's learned from the purchases
  packSize?: number; // Units in one pack, only for a known daily use
  leadDays: number; // How many days before running out to buy again
  trackKm?: boolean; // Ask for the odometer reading with each purchase
  stockCount?: StockCount; // Last manual count, only for a known daily use
}

export interface StockCount {
  date: string; // YYYY-MM-DD format
  remaining: number;
  countedAt: string; // ISO timestamp, to tell which purchases of that day were included
}

export interface RecurringPayment {
  id: string;
  name: string;
  amount: number; // For variable payments: the usual price, used until there are purchases
  frequency: Frequency;
  dueDay: number; // 1-31, not used for variable payments
  category?: string;
  startDate: string; // ISO date string - when this payment started
  variable?: VariableSettings; // Set when frequency is 'variable'
  createdAt: string;
  updatedAt: string;
}

/** One purchase of a variable payment */
export interface Purchase {
  id: string;
  paymentId: string;
  date: string; // YYYY-MM-DD format
  amount: number;
  quantity?: number; // In the unit of the payment
  odometer?: number; // km
  createdAt: string;
}

export interface PaymentOccurrence {
  payment: RecurringPayment;
  date: Date;
  amount: number;
  purchase?: Purchase; // Set when this is a logged purchase
  isPredicted?: boolean; // Set when the date and amount are an estimate
}
