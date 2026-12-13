// Links from the NK shop to the workshop service pages (static pages built from web/, outside /shop, so the paths are
// written raw and never go through u()). NK only: the Kampi Store build gets nothing. Pure, no imports.
// Paths and names follow web/src/data/services.ts.

export interface ServiceLink { href: string; name: string }
export interface ContextLink { href: string; before: string; label: string }

const FOOTER: ServiceLink[] = [
  { href: '/services/caravan-service/', name: 'Caravan service' },
  { href: '/services/repairs/', name: 'Caravan repairs' },
  { href: '/services/solar-electrical/', name: 'Electrical and solar' },
  { href: '/services/recoveries/', name: 'Caravan recoveries' },
  { href: '/services/lift-kits/', name: '50 mm lift kits' },
];

const ELECTRICAL: ContextLink = { href: '/services/solar-electrical/', before: 'Wiring, battery or solar job on your caravan? See our ', label: 'caravan electrical and solar work' };
const REPAIRS: ContextLink = { href: '/services/repairs/', before: 'Pump, geyser or plumbing trouble in your caravan? See our ', label: 'caravan repairs' };

// Exact category handles from the live shop sitemap. No parent inheritance: a handle that is not listed gets no link.
// victron-ev-charging is left out on purpose: the service page is about caravans, not EV charge points.
const ELECTRICAL_HANDLES = [
  'solar-power', 'batteries-power', 'cables-plugs-connectors', 'charge-controllers-monitoring', 'inverters-chargers',
  'power-accessories', 'power-boxes-distribution', 'solar-panels',
  'lighting', 'camping-lighting', 'caravan-vehicle-lights', 'led-strips-accessories', 'electrical-fittings-sockets',
  'renogy', 'renogy-batteries', 'renogy-controllers-monitoring', 'renogy-inverters-chargers',
  'renogy-power-boxes-distribution', 'renogy-solar-panels',
  'victron-energy', 'victron-batteries-energy-storage', 'victron-battery-chargers', 'victron-cables-fuses-accessories',
  'victron-dc-dc-converters', 'victron-inverter-chargers', 'victron-inverters', 'victron-monitoring-gx',
  'victron-solar-charge-controllers', 'victron-solar-panels',
];
const REPAIR_HANDLES = ['water-plumbing', 'water-pumps', 'gas-water-heaters'];

const BY_HANDLE = new Map<string, ContextLink>([
  ...ELECTRICAL_HANDLES.map((h) => [h, ELECTRICAL] as const),
  ...REPAIR_HANDLES.map((h) => [h, REPAIRS] as const),
]);

export const footerServiceLinks = (brandKey: string): ServiceLink[] => (brandKey === 'nk' ? FOOTER : []);

export const categoryServiceLink = (brandKey: string, handle: string | null | undefined): ContextLink | null =>
  (brandKey === 'nk' && handle ? BY_HANDLE.get(handle) ?? null : null);

// A product page shows one of the product's categories, but the other ones can rule the link out: an EV charging
// product also sits in power-accessories, and it gets no caravan wiring link.
const NO_LINK_HANDLES = ['victron-ev-charging'];

export const productServiceLink = (brandKey: string, shownHandle: string | null | undefined, ownHandles: string[]): ContextLink | null =>
  (ownHandles.some((h) => NO_LINK_HANDLES.includes(h)) ? null : categoryServiceLink(brandKey, shownHandle));
