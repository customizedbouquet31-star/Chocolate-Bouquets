export interface DiscountResult {
  discountPercent: number;
  appliedCode: string;
  discountAmount: number;
  finalPrice: number;
}

const VALID_COUPONS: Record<string, { percent: number; minTotal: number }> = {
  WELCOME10: { percent: 10, minTotal: 0 },
  CHOCO10: { percent: 10, minTotal: 1000 },
  CHOCO20: { percent: 20, minTotal: 1999 },
  CHOCO30: { percent: 30, minTotal: 2999 },
};

/**
 * Calculates automatic tier discounts and optional promo code discounts (e.g. Welcome10).
 * Always picks the highest valid discount available to the customer.
 */
export function calculateCartDiscount(
  totalPrice: number,
  promoCodeInput?: string
): DiscountResult {
  if (totalPrice <= 0) {
    return { discountPercent: 0, appliedCode: '', discountAmount: 0, finalPrice: 0 };
  }

  // Automatic tier discount
  let discountPercent = 0;
  let appliedCode = '';

  if (totalPrice >= 2999) {
    discountPercent = 30;
    appliedCode = 'CHOCO30';
  } else if (totalPrice >= 1999) {
    discountPercent = 20;
    appliedCode = 'CHOCO20';
  } else if (totalPrice > 999) {
    discountPercent = 10;
    appliedCode = 'CHOCO10';
  }

  // Explicit promo code (such as WELCOME10 for orders <= 999)
  const cleanCode = (promoCodeInput || '').trim().toUpperCase();
  if (cleanCode && VALID_COUPONS[cleanCode]) {
    const rule = VALID_COUPONS[cleanCode];
    if (totalPrice >= rule.minTotal && rule.percent > discountPercent) {
      discountPercent = rule.percent;
      appliedCode = cleanCode;
    }
  }

  const discountAmount = Math.round((totalPrice * discountPercent) / 100);
  const finalPrice = Math.max(0, totalPrice - discountAmount);

  return { discountPercent, appliedCode, discountAmount, finalPrice };
}

