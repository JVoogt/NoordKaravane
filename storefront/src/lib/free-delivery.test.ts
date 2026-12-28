import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartWeightG, freeDelivery, kg } from './free-delivery.ts';

const rule = { thresholdZar: 2500, maxWeightG: 5000 };

test('two pre-1986 shock absorbers (R3,738, 6 kg) are not promised free delivery', () => {
  const w = cartWeightG([{ quantity: 2, variant: { weight: 3000 } }]);
  assert.equal(w, 6000);
  assert.equal(freeDelivery(3738, w, rule), 'heavy');
});
test('a heavy order under the threshold is not told to spend more', () => {
  assert.equal(freeDelivery(1000, 15000, rule), 'heavy');
});
test('both limits are inclusive, as in the courier module', () => {
  assert.equal(freeDelivery(2500, 5000, rule), 'free');
  assert.equal(freeDelivery(2499.99, 5000, rule), 'short');
  assert.equal(freeDelivery(2500, 5001, rule), 'heavy');
});
test('a missing weight limit never promises free delivery', () => {
  assert.equal(freeDelivery(9000, 100, { thresholdZar: 2500, maxWeightG: undefined as unknown as number }), 'heavy');
});
test('weights add up over lines, unknown ones count as 0', () => {
  assert.equal(cartWeightG([{ quantity: 3, variant: { weight: 500 } }, { quantity: 2, variant: { weight: null } }, { quantity: 1 }]), 1500);
  assert.equal(cartWeightG(undefined), 0);
});
test('kg formats grams', () => { assert.equal(kg(5000), '5 kg'); assert.equal(kg(7500), '7.5 kg'); });
