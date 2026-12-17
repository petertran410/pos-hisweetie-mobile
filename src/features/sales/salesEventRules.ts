import type { CartLine } from './cart';

/**
 * Bán hàng sự kiện (cấu hình ở web, Cài đặt › Sự kiện bán hàng): bán cho khách
 * sự kiện ở chi nhánh của sự kiện thì chỉ bán được hàng nguồn (phiếu chuyển / hóa đơn), tồn
 * tính theo phiếu, QR trên phiếu in dùng tài khoản cố định. Máy chủ luôn kiểm
 * lại khi lưu; app kiểm trước để báo sớm.
 */
export interface ActiveSalesEvent {
  id: number;
  name: string;
  bankAccount: { bankCode: string; accountNumber: string; accountHolder: string } | null;
}

export interface EventStockRow {
  productId: number;
  productCode: string;
  productName: string;
  /** SL nguồn: nhận từ phiếu chuyển + SL hóa đơn nguồn. */
  received: number;
  sold: number;
  /** Đơn đặt hàng đang giữ. */
  reserved: number;
  /** Còn bán được cho chứng từ đang mở. */
  remaining: number;
}

export type EventStock = Map<number, EventStockRow>;

/** Tổng SL đang bán theo sản phẩm (cộng mọi dòng của cùng sản phẩm). */
export function sellingByProduct(lines: CartLine[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const l of lines) map.set(l.product.id, (map.get(l.product.id) ?? 0) + l.quantity);
  return map;
}

/** Lỗi khi giỏ có hàng ngoài phiếu hoặc vượt tồn phiếu; null = hợp lệ. */
export function eventStockProblem(lines: CartLine[], stock: EventStock): string | null {
  const notIn: string[] = [];
  const over: string[] = [];
  const names = new Map(lines.map((l) => [l.product.id, `${l.product.code} ${l.product.name}`]));
  for (const [productId, qty] of sellingByProduct(lines)) {
    if (qty <= 0) continue;
    const row = stock.get(productId);
    const label = names.get(productId) ?? String(productId);
    if (!row || row.received <= 0) notIn.push(label);
    else if (qty > row.remaining) over.push(`${label}: còn ${Math.max(0, row.remaining)}, đang bán ${qty}`);
  }
  const parts: string[] = [];
  if (notIn.length) parts.push(`Không có trong hàng nguồn của sự kiện (phiếu chuyển / hóa đơn): ${notIn.join(', ')}`);
  if (over.length) parts.push(`Vượt tồn phiếu sự kiện — ${over.join('; ')}`);
  return parts.length ? parts.join('. ') : null;
}

/** Dòng mô tả sự kiện cho banner. */
export function eventBannerMessage(event: ActiveSalesEvent): string {
  const bank = event.bankAccount
    ? ` QR thanh toán: ${event.bankAccount.bankCode} ${event.bankAccount.accountNumber} — ${event.bankAccount.accountHolder}.`
    : '';
  return `Chỉ bán hàng có trong hàng nguồn của sự kiện (phiếu chuyển / hóa đơn), tồn tính theo hàng nguồn.${bank}`;
}
