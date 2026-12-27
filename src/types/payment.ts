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
  usePerDay?: number; // Known daily use. When missing, it's learned from the purchases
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
  amount: number; // 0 for variable payments, where each purchase has its own amount
  frequency: Frequency;
  dueDay: number; // 1-31, not used for variable payments
  category?: string;
  startDate: string; // ISO date string - when this payment started
  variable?: VariableSettings; // Set when frequency is 'variable'
  createdAt: string;
  updatedAt: string;
}

/** What's entered for a purchase */
export type PurchaseData = Omit<Purchase, 'id' | 'paymentId' | 'createdAt'>;

/** One purchase of a variable payment */
export interface Purchase {
  id: string;
  paymentId: string;
  date: string; // YYYY-MM-DD format, the day you filled up or started using it
  amount: number;
  quantity?: number; // In total, e.g. liters or capsules
  packs?: number; // How many packs the quantity is divided over, 1 when missing
  odometer?: number; // km
  createdAt: string;
}

export interface PaymentOccurrence {
  payment: RecurringPayment;
  date: Date;
  amount: number;
  purchase?: Purchase; // Set when this is a logged purchase
  isPredicted?: boolean; // Set when the date and amount are an estimate
  predictedPacks?: number; // How many packs the estimated amount is for
}
