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

export interface AdminOrderWhatsAppParams {
  id: string;
  customer_name: string;
  customer_phone: string;
  total_amount: number;
  status: string;
  delivery_address?: string;
  items?: Array<{ name: string; quantity: number; price_at_time: number }>;
}

export function formatWhatsAppPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildAdminOrderWhatsAppUrl(order: AdminOrderWhatsAppParams): string {
  const phone = formatWhatsAppPhone(order.customer_phone);
  if (!phone) return '';

  const orderRef = `#${order.id.slice(0, 8).toUpperCase()}`;
  const statusLabel = order.status.charAt(0).toUpperCase() + order.status.slice(1);

  const itemsText =
    order.items && order.items.length > 0
      ? `\n\n*Items:*\n` +
        order.items
          .map((item, idx) => `${idx + 1}. ${item.name} (Qty: ${item.quantity}) - Rs. ${item.price_at_time * item.quantity}`)
          .join('\n')
      : '';

  const addressText = order.delivery_address ? `\n\n*Delivery Address:*\n${order.delivery_address}` : '';

  const message =
    `Hi ${order.customer_name}! Thank you for ordering from *The Chocolate Bouquet*.\n\n` +
    `*Order ID:* ${orderRef}\n` +
    `*Order Status:* ${statusLabel}\n` +
    `*Total Amount:* Rs. ${order.total_amount}` +
    `${itemsText}${addressText}\n\n` +
    `Let us know if you have any questions or customization updates!`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

