/** Google Customer Reviews survey opt-in (Merchant Center). Pure: no astro:*, no env. NK only; Kampi Store has its own seller. */
export const GCR_MERCHANT_ID = 5905086156;

/** Days from order to the door we promise Google: 2-5 working days to prepare, then courier or Pudo. Collection skips the courier. */
export const GCR_WORKING_DAYS = { ship: 8, collect: 5 } as const;

/** `from` plus n working days (Mon to Fri; public holidays ignored, a day late is harmless), as YYYY-MM-DD in UTC. */
export function estimatedDeliveryDate(from: Date, workingDays: number): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  let left = workingDays;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

export interface OptInInput { orderRef: string; email: string; collect: boolean; now?: Date }

/** The fields gapi.surveyoptin.render wants. order_id is the NK reference the customer sees, so it matches their email. */
export function optInConfig({ orderRef, email, collect, now = new Date() }: OptInInput) {
  return {
    merchant_id: GCR_MERCHANT_ID,
    order_id: orderRef,
    email,
    delivery_country: 'ZA',
    estimated_delivery_date: estimatedDeliveryDate(now, collect ? GCR_WORKING_DAYS.collect : GCR_WORKING_DAYS.ship),
  };
}
