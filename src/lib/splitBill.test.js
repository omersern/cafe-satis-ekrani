import test from 'node:test';
import assert from 'node:assert/strict';
import { recomputePaidFromPayments, splitRemaining } from './splitBill.js';

const sum = (list) => Math.round(list.reduce((a, b) => a + b, 0) * 100) / 100;

test('kalan tutar kalan kişilere bölünür, ödeme silinince kişi geri gelir', () => {
  const plan = splitRemaining(null, 100, 3, 1);
  assert.equal(sum(plan.shares), 100);
  assert.equal(plan.baselinePaymentCount, 1);

  const before = { amount: '20.00' };
  const first = { amount: String(plan.shares[0]) };
  const paid = { ...plan, paid: recomputePaidFromPayments(plan.shares, [before, first], 1) };
  assert.deepEqual(paid.paid, [true, false, false]);

  // Kalan 2 kişi yerine 1 kişi öder
  const one = splitRemaining(paid, 100 - plan.shares[0], 1, 2);
  assert.equal(one.shares.length, 2);
  assert.equal(sum(one.shares), 100);
  assert.equal(one.baselinePaymentCount, 1);

  // İlk kişinin ödemesi silindi
  assert.deepEqual(recomputePaidFromPayments(paid.shares, [before], 1), [false, false, false]);
});
