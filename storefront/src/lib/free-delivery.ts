// The free-delivery promise, on the same terms the courier module charges by (backend sa-courier shippingPrice):
// the order reaches the threshold AND its total weight is within the limit. Never promise on the amount alone.
interface WeighedLine { quantity: number; variant?: { weight?: number | null } | null }

/** Total order weight in grams. Unknown weights count as 0, as they do in the courier module. */
export const cartWeightG = (items: readonly WeighedLine[] | null | undefined): number =>
  (items ?? []).reduce((s, i) => s + Number(i.variant?.weight ?? 0) * i.quantity, 0);

export interface FreeRule { thresholdZar: number; maxWeightG: number }

/** `heavy`: too heavy to ever be delivered free, whatever it costs. `short`: light enough, spend more. */
export const freeDelivery = (basisZar: number, weightG: number, rule: FreeRule): 'free' | 'short' | 'heavy' =>
  !(weightG <= rule.maxWeightG) ? 'heavy' : basisZar >= rule.thresholdZar ? 'free' : 'short';

export const kg = (g: number): string => `${g / 1000} kg`;
