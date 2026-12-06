import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimatedDeliveryDate, optInConfig } from './customer-reviews.ts';

test('estimatedDeliveryDate skips weekends', () => {
  // Wed 2026-12-02 + 3 working days = Mon 2026-12-07
  assert.equal(estimatedDeliveryDate(new Date('2026-12-02T10:00:00Z'), 3), '2026-12-07');
  // Sat 2026-12-05 + 1 = Mon 2026-12-07
  assert.equal(estimatedDeliveryDate(new Date('2026-12-05T10:00:00Z'), 1), '2026-12-07');
});

test('optInConfig carries the required fields; collection is sooner than shipping', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const ship = optInConfig({ orderRef: 'NK123', email: 'a@b.co', collect: false, now });
  const col = optInConfig({ orderRef: 'NK123', email: 'a@b.co', collect: true, now });
  assert.equal(ship.merchant_id, 5905086156);
  assert.equal(ship.order_id, 'NK123');
  assert.equal(ship.delivery_country, 'ZA');
  assert.match(ship.estimated_delivery_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(col.estimated_delivery_date < ship.estimated_delivery_date);
});
