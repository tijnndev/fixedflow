import AsyncStorage from '@react-native-async-storage/async-storage';
import { Purchase } from '../types/payment';

const STORAGE_KEY = '@fixedflow_purchases';

/** Throws when reading fails, so a failed read is never saved over the existing purchases */
async function readPurchases(): Promise<Purchase[]> {
  const data = await AsyncStorage.getItem(STORAGE_KEY);
  return data ? JSON.parse(data) : [];
}

async function writePurchases(purchases: Purchase[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(purchases));
}

/**
 * Service for the logged purchases of variable payments
 */
export const purchaseService = {
  /**
   * Get the purchases of all payments
   */
  async getPurchases(): Promise<Purchase[]> {
    try {
      return await readPurchases();
    } catch (error) {
      console.error('Error loading purchases:', error);
      return [];
    }
  },

  /**
   * Log a new purchase
   */
  async addPurchase(purchase: Omit<Purchase, 'id' | 'createdAt'>): Promise<Purchase> {
    const purchases = await readPurchases();
    const newPurchase: Purchase = {
      ...purchase,
      id: Date.now().toString(),
      createdAt: new Date().toISOString(),
    };
    await writePurchases([...purchases, newPurchase]);
    return newPurchase;
  },

  /**
   * Correct a logged purchase
   */
  async updatePurchase(
    id: string,
    updates: Omit<Purchase, 'id' | 'paymentId' | 'createdAt'>
  ): Promise<void> {
    const purchases = await readPurchases();
    await writePurchases(
      purchases.map(purchase => (purchase.id === id ? { ...purchase, ...updates } : purchase))
    );
  },

  /**
   * Delete a purchase
   */
  async deletePurchase(id: string): Promise<void> {
    const purchases = await readPurchases();
    await writePurchases(purchases.filter(purchase => purchase.id !== id));
  },

  /**
   * Delete all purchases of a payment (when the payment is deleted)
   */
  async deletePurchasesOfPayment(paymentId: string): Promise<void> {
    const purchases = await readPurchases();
    await writePurchases(purchases.filter(purchase => purchase.paymentId !== paymentId));
  },
};
