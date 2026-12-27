import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
};
Object.assign(globalThis, { window: { localStorage }, localStorage });

import { purchaseService } from './purchases';
import { storageService } from './storage';

beforeEach(() => stored.clear());

test('purchases can be added, corrected and deleted', async () => {
  const added = await purchaseService.addPurchase({ paymentId: 'fuel', date: '2026-12-01', amount: 60, quantity: 40 });
  assert.deepEqual(await purchaseService.getPurchases(), [added]);

  await purchaseService.updatePurchase(added.id, { date: '2026-12-02', amount: 65, quantity: undefined });
  const [updated] = await purchaseService.getPurchases();
  assert.equal(updated.amount, 65);
  assert.equal(updated.quantity, undefined);
  assert.equal(updated.paymentId, 'fuel');

  await purchaseService.deletePurchase(added.id);
  assert.deepEqual(await purchaseService.getPurchases(), []);
});

test('deleting a payment deletes only its own purchases', async () => {
  const fuel = await storageService.addPayment({
    name: 'Fuel', amount: 60, frequency: 'variable', dueDay: 1, startDate: '2026-12-01',
    variable: { unit: 'L', leadDays: 0 },
  });
  await purchaseService.addPurchase({ paymentId: fuel.id, date: '2026-12-01', amount: 60 });
  await purchaseService.addPurchase({ paymentId: 'other', date: '2026-12-01', amount: 10 });

  await storageService.deletePayment(fuel.id);
  assert.deepEqual((await purchaseService.getPurchases()).map(purchase => purchase.paymentId), ['other']);
});

test('a failed read does not overwrite the existing purchases', async () => {
  stored.set('@fixedflow_purchases', '{broken');
  await assert.rejects(
    purchaseService.addPurchase({ paymentId: 'fuel', date: '2026-12-01', amount: 60 })
  );
  assert.equal(stored.get('@fixedflow_purchases'), '{broken');
});
