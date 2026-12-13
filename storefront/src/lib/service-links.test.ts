import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { categoryServiceLink, footerServiceLinks, productServiceLink } from './service-links.ts';

const SOLAR = '/services/solar-electrical/';
const REPAIRS = '/services/repairs/';
const hrefFor = (handle: string) => categoryServiceLink('nk', handle)?.href ?? null;
const catalogue: { handle: string }[] = JSON.parse(readFileSync(new URL('../../../catalogue/categories.json', import.meta.url), 'utf8'));

test('NK footer links all five workshop pages, as written outside /shop', () => {
  assert.deepEqual(footerServiceLinks('nk').map((l) => [l.href, l.name]), [
    ['/services/caravan-service/', 'Caravan service'],
    ['/services/repairs/', 'Caravan repairs'],
    ['/services/solar-electrical/', 'Electrical and solar'],
    ['/services/recoveries/', 'Caravan recoveries'],
    ['/services/lift-kits/', '50 mm lift kits'],
  ]);
});

test('every linked path is a service page the workshop site builds', () => {
  const links = footerServiceLinks('nk');
  assert.equal(links.length, 5);
  for (const l of links) {
    const slug = l.href.split('/')[2];
    assert.ok(existsSync(new URL(`../../../web/src/content/services/${slug}.md`, import.meta.url)), l.href);
  }
});

test('footer names are the names the workshop site gives its service pages', () => {
  const source = readFileSync(new URL('../../../web/src/data/services.ts', import.meta.url), 'utf8');
  const names = new Map([...source.matchAll(/slug: '([^']+)',\s+name: '([^']+)'/g)].map((m) => [m[1], m[2]]));
  assert.equal(names.size, 5);
  for (const l of footerServiceLinks('nk')) assert.equal(l.name, names.get(l.href.split('/')[2]), l.href);
});

test('battery, solar, power, charging, lighting and electrical categories link to electrical and solar', () => {
  for (const h of ['solar-power', 'batteries-power', 'solar-panels', 'inverters-chargers', 'charge-controllers-monitoring',
    'power-accessories', 'power-boxes-distribution', 'cables-plugs-connectors', 'electrical-fittings-sockets',
    'lighting', 'caravan-vehicle-lights', 'led-strips-accessories', 'camping-lighting',
    'renogy', 'renogy-batteries', 'victron-energy', 'victron-inverters', 'victron-cables-fuses-accessories']) {
    assert.equal(hrefFor(h), SOLAR, h);
  }
});

test('water, plumbing, pump and geyser categories link to repairs', () => {
  for (const h of ['water-plumbing', 'water-pumps', 'gas-water-heaters']) assert.equal(hrefFor(h), REPAIRS, h);
});

test('a category with no clear service gets no link, and a parent never leaks into a child', () => {
  for (const h of ['camping-gear', 'caravan-parts', 'gas-braai', 'camping-clothing', 'jacks-towing', 'steps-stabilisers',
    'tyre-inflators-gauges', 'merchandise', 'victron-ev-charging', 'no-such-category', 'constructor', '', null, undefined]) {
    assert.equal(categoryServiceLink('nk', h), null, String(h));
  }
});

test('the whole real category tree maps to 29 electrical, 3 repairs and nothing else', () => {
  const hrefs = catalogue.map((c) => hrefFor(c.handle));
  assert.equal(hrefs.filter((h) => h === SOLAR).length, 29);
  assert.equal(hrefs.filter((h) => h === REPAIRS).length, 3);
  assert.equal(hrefs.filter((h) => h === null).length, catalogue.length - 32);
});

test('the Kampi Store gets no workshop links anywhere', () => {
  assert.deepEqual(footerServiceLinks('kampi'), []);
  for (const c of catalogue) assert.equal(categoryServiceLink('kampi', c.handle), null, c.handle);
});

test('link copy has no em dash and no digits', () => {
  for (const h of ['solar-power', 'water-pumps']) {
    const l = categoryServiceLink('nk', h)!;
    assert.ok(l.before.length > 0 && l.label.length > 0);
    assert.ok(!(l.before + l.label).includes(String.fromCharCode(0x2014)), 'em dash');
    assert.doesNotMatch(l.before + l.label, /\d/);
  }
});

// Category handles of a real catalogue product (products.json names its categories; the shop works with handles).
const products: { handle: string; categories: string[] }[] = JSON.parse(readFileSync(new URL('../../../catalogue/products.json', import.meta.url), 'utf8'));
const handlesOf = (handle: string) => {
  const p = products.find((x) => x.handle === handle);
  assert.ok(p, handle);
  return p.categories.map((n) => (catalogue as { handle: string; name?: string }[]).find((c) => c.name === n)?.handle ?? n);
};

test('an EV charging product gets no caravan wiring link, whichever category the page shows', () => {
  for (const h of ['victron-ev-charging-station', 'victron-front-panel-for-ev-charging-station-ns']) {
    const own = handlesOf(h);
    assert.ok(own.includes('victron-ev-charging') && own.includes('power-accessories'), own.join(' '));
    assert.equal(productServiceLink('nk', 'power-accessories', own), null, h);
  }
});

test('any other product keeps the link of the category the page shows', () => {
  assert.equal(productServiceLink('nk', 'power-accessories', ['power-accessories', 'solar-power'])?.href, SOLAR);
  assert.equal(productServiceLink('nk', 'water-pumps', ['water-pumps'])?.href, REPAIRS);
  assert.equal(productServiceLink('nk', undefined, []), null);
  assert.equal(productServiceLink('kampi', 'power-accessories', ['power-accessories']), null);
});
