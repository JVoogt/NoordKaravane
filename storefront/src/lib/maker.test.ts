import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makerBrand } from './maker.ts';

test('names the maker from the first word of the title', () => {
  assert.equal(makerBrand('Victron Orion XS DC-DC battery charger'), 'Victron Energy');
  assert.equal(makerBrand('Renogy Rover Li 30A MPPT Solar Charge Controller'), 'Renogy');
  assert.equal(makerBrand('Born Free Kudu Camp Chair'), 'Born Free');
  assert.equal(makerBrand('BraaiMaxx Stratos 2 Burner Patio Braai'), 'BraaiMaxx');
  assert.equal(makerBrand('Cadac Skottel Braai'), 'Cadac');
});

test('returns null for unknown or empty titles so the shop brand is used', () => {
  assert.equal(makerBrand('Window rubber seal'), null);
  assert.equal(makerBrand(undefined), null);
});
