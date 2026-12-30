export interface WhatsAppOrderItem {
  name: string;
  quantity: number;
  price: number;
}

export interface WhatsAppOrderParams {
  items: WhatsAppOrderItem[];
  finalPrice: number;
  appliedCode?: string;
  discountAmount?: number;
  addressStr?: string;
  orderRef?: string;
  phoneNumber?: string;
}

export function buildWhatsAppOrderUrl({
  items,
  finalPrice,
  appliedCode = '',
  discountAmount = 0,
  addressStr,
  orderRef = '',
  phoneNumber = '919315274580',
}: WhatsAppOrderParams): string {
  const itemsSummary = items
    .map((item, idx) => `${idx + 1}. ${item.name} (Qty: ${item.quantity}) - Rs. ${item.price * item.quantity}`)
    .join('\n');

  const couponNote = appliedCode ? `\nApplied Coupon: ${appliedCode} (-Rs. ${discountAmount})` : '';
  const refNote = orderRef ? `*Order Reference:* ${orderRef}%0A` : '';
  const addressBlock = addressStr
    ? `%0A%0A*Delivery Address:*%0A${encodeURIComponent(addressStr)}%0A%0APlease confirm my order and share payment details!`
    : `%0A%0APlease let me know the delivery timeframe and payment details!`;

  const waMsg = `Hello! I would like to place an order from The Chocolate Bouquet:%0A%0A${refNote}*Order Items:*%0A${encodeURIComponent(
    itemsSummary
  )}${encodeURIComponent(couponNote)}%0A*Total Payable:* Rs. ${finalPrice}${addressBlock}`;

  return `https://wa.me/${phoneNumber}?text=${waMsg}`;
}

