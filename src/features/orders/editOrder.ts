/**
 * "Xử lý đơn hàng" / "Xử lý hóa đơn" (giống web): mở chứng từ ra sửa rồi Lưu
 * (đơn đặt hàng còn chuyển được sang tạo hóa đơn). Chứng từ được nạp vào 1
 * giỏ riêng, không đụng giỏ Bán hàng.
 *
 * Khi lưu chỉ gửi phần đã đổi. Đơn đặt hàng (`PUT /orders/:id`): gửi lại
 * `items` là tính lại khuyến mãi, gửi lại bảng giá là tra lại bảng giá.
 * Hóa đơn (`PUT /invoices/:id`): đổi hàng / giảm giá / bảng giá thì backend
 * hủy hóa đơn cũ và tạo hóa đơn mới (mã thêm đuôi .01, .02…).
 * Chứng từ có khuyến mãi thì app không sửa hàng/khách (app chưa áp dụng
 * khuyến mãi).
 *
 * GTGT dòng (SP007601, xem `sales/lineVat.ts`): giá đã lưu gồm GTGT, mở ra thì
 * bóc GTGT về giá chưa GTGT. Dòng chứng từ cũ (GTGT trống) được trừ 8% một lần
 * khi dòng hàng còn gửi lại được, rồi bắt chọn GTGT trước khi lưu.
 */
import { toSaleCustomer, toSaleProduct, type RawCustomer, type RawProduct } from '../sales/mappers';
import { cartTotals, EMPTY_CART, EMPTY_DELIVERY, type CartLine, type CartState, type Delivery, type LineOrigin } from '../sales/cart';
import {
  findLineVatMissing,
  fromSavedLinePrice,
  getLineTotal,
  getSavedLinePrice,
  lineVatMissingMessage,
} from '../sales/lineVat';
import type { Discount } from '../sales/totals';
import { ORDER_STATUS, type DocKind } from './model';

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

interface RawEditItem {
  id: number;
  productId: number;
  productCode?: string | null;
  productName?: string | null;
  quantity?: string | number;
  quantityUnit?: string | null;
  conversionValueSnapshot?: string | number | null;
  price?: string | number;
  discount?: string | number;
  discountRatio?: string | number;
  note?: string | null;
  conditionType?: string | null;
  soldExpiryDate?: string | null;
  lineType?: string | null;
  isGift?: boolean | null;
  promotionId?: number | null;
  promotion?: { name?: string | null } | null;
  /** % GTGT dòng (0 | 5); null = dòng chứng từ cũ. */
  lineVatRate?: string | number | null;
  product?: RawProduct | null;
}

/** Phần dữ liệu `GET /orders/:id` cần để sửa đơn. */
export interface RawOrderForEdit {
  id: number;
  code: string;
  status?: number;
  branchId?: number | null;
  updatedAt?: string | null;
  customer?: RawCustomer | null;
  priceBookId?: number | null;
  priceBookName?: string | null;
  discount?: string | number;
  discountRatio?: string | number;
  shippingFee?: string | number;
  description?: string | null;
  items?: RawEditItem[];
  payments?: { amount?: string | number; status?: number | null }[];
  paymentNotes?: { paymentType?: string | null; amount?: string | number | null }[];
  delivery?: {
    receiver?: string | null;
    contactNumber?: string | null;
    address?: string | null;
    locationName?: string | null;
    wardName?: string | null;
    noteForDriver?: string | null;
    weight?: string | number | null;
    weightUnit?: string | null;
    length?: string | number | null;
    width?: string | number | null;
    height?: string | number | null;
  } | null;
  invoices?: { status: number }[];
}

/** Phần dữ liệu `GET /invoices/:id` cần để sửa hóa đơn (dòng hàng ở `details`). */
export interface RawInvoiceForEdit extends Omit<RawOrderForEdit, 'items' | 'invoices'> {
  details?: RawEditItem[];
  orderId?: number | null;
}

export interface OrderEditMeta {
  /** Đơn đặt hàng hay hóa đơn. */
  kind: DocKind;
  docId: number;
  code: string;
  status: number;
  branchId: number | null;
  updatedAt: string | null;
  /** Đơn có khuyến mãi: app không sửa hàng và khách (sửa trên web). */
  promoLocked: boolean;
  /** Đã có hóa đơn chưa hủy: không sửa đơn nữa, chỉ tạo tiếp hóa đơn (giống web). */
  invoiced: boolean;
  /** Tiền khách đã trả/đặt cọc trên đơn. */
  paidBefore: number;
  /** Kiện hàng: giữ nguyên khi lưu lại thông tin giao hàng. */
  parcel: { weight: number; weightUnit: string; length: number; width: number; height: number };
  /**
   * Đơn như đã lưu (dòng chứng từ cũ chưa trừ 8%), để biết cần gửi lại gì: dòng
   * cũ đã trừ 8% trong giỏ được tính là đã đổi → lưu là ghi giá mới.
   */
  original: CartState;
  /** Đơn lúc mở như đang hiện (dòng cũ đã trừ 8%), để hỏi "bỏ thay đổi" đúng lúc. */
  opened: CartState;
}

const isPromoItem = (it: RawEditItem) => it.lineType === 'discounted_buy' || it.lineType === 'gift' || !!it.isGift;

/** `reduceLegacy`: dòng chứng từ cũ (GTGT trống) được trừ 8% (xem `fromSavedLinePrice`). */
function toLine(it: RawEditItem, branchId: number | null, reduceLegacy: boolean): CartLine {
  const savedPrice = num(it.price);
  const ratio = num(it.discountRatio);
  // Gộp giảm % của dòng (đơn cũ) vào giảm theo tiền như app đang dùng.
  const savedDiscount =
    ratio > 0 ? Math.min(savedPrice, Math.round(num(it.discount) + (savedPrice * ratio) / 100)) : num(it.discount);
  const vat = fromSavedLinePrice(
    {
      product: { code: it.productCode || it.product?.code },
      price: savedPrice,
      discount: savedDiscount,
      lineVatRate: isPromoItem(it) ? 0 : it.lineVatRate,
    },
    { reduceLegacy },
  );
  const base = it.product
    ? toSaleProduct(it.product, branchId)
    : {
        id: it.productId,
        code: '',
        name: '',
        unit: null,
        basePrice: savedPrice,
        conversionValue: null,
        image: null,
        onHand: null,
        weightGrams: null,
      };
  const origin: LineOrigin = {
    conditionType: it.conditionType === 'damaged' || it.conditionType === 'near_expiry' ? it.conditionType : 'normal',
    soldExpiryDate: it.soldExpiryDate ?? null,
    quantityUnit: it.quantityUnit === 'carton' ? 'carton' : 'base',
    conversionValueSnapshot: num(it.conversionValueSnapshot) > 0 ? num(it.conversionValueSnapshot) : 1,
    lineType: it.lineType === 'discounted_buy' ? 'discounted_buy' : it.isGift || it.lineType === 'gift' ? 'gift' : 'normal',
    promotionName: it.promotion?.name ?? null,
  };
  return {
    rowId: `o${it.id}`,
    // Tên/mã theo đơn (giống phiếu), hàng hóa hiện tại cho giá gốc, tồn kho.
    product: { ...base, id: it.productId, code: it.productCode || base.code, name: it.productName || base.name },
    quantity: num(it.quantity),
    price: vat.price,
    discount: vat.discount,
    note: it.note ?? '',
    origin,
    ...(vat.lineVatRate != null ? { lineVatRate: vat.lineVatRate } : null),
    ...(vat.legacyLine ? { legacyLine: true, listPrice: vat.listPrice } : null),
  };
}

function toDocEdit(
  kind: DocKind,
  r: RawOrderForEdit | RawInvoiceForEdit,
  items: RawEditItem[],
  branchId: number | null,
): { cart: CartState; meta: OrderEditMeta } {
  const promoLocked = items.some((it) => isPromoItem(it) || it.promotionId != null);
  // Trừ 8% dòng cũ chỉ khi dòng hàng còn gửi lại được (giống web bỏ qua khi khóa
  // dòng): không có khuyến mãi, và là hóa đơn hoặc đơn Phiếu tạm (backend chặn
  // đổi dòng của đơn đã xác nhận).
  const reduceLegacy = !promoLocked && (kind === 'invoice' || num(r.status) === ORDER_STATUS.pending.code);
  const lines = items.map((it) => toLine(it, branchId, reduceLegacy));
  const ratio = num(r.discountRatio);
  const orderDiscount: Discount = ratio > 0 ? { type: 'percent', value: ratio } : { type: 'amount', value: num(r.discount) };
  const d = r.delivery;
  const delivery: Delivery = d
    ? {
        receiver: d.receiver ?? '',
        contactNumber: d.contactNumber ?? '',
        address: d.address ?? '',
        locationName: d.locationName ?? '',
        wardName: d.wardName ?? '',
        noteForDriver: d.noteForDriver ?? '',
      }
    : EMPTY_DELIVERY;
  const note = r.paymentNotes?.[0];
  const payKind = note?.paymentType === 'cash' || note?.paymentType === 'transfer' ? note.paymentType : null;
  const cart: CartState = {
    ...EMPTY_CART,
    mode: kind,
    lines,
    customer: r.customer ? toSaleCustomer(r.customer) : null,
    delivery,
    priceBookId: r.priceBookId ?? null,
    priceBookName: r.priceBookName ?? null,
    orderDiscount,
    shippingFee: num(r.shippingFee),
    payKind,
    cashAmount: payKind === 'cash' ? num(note?.amount) : 0,
    paidAmount: 0,
    accountId: null,
    note: r.description ?? '',
  };
  return {
    cart,
    meta: {
      kind,
      docId: r.id,
      code: r.code,
      status: num(r.status),
      branchId: r.branchId ?? null,
      updatedAt: r.updatedAt ?? null,
      promoLocked,
      invoiced: kind === 'order' && ((r as RawOrderForEdit).invoices ?? []).some((i) => i.status !== 2),
      paidBefore: (r.payments ?? []).filter((p) => p.status !== 2).reduce((s, p) => s + num(p.amount), 0),
      parcel: {
        weight: num(d?.weight),
        weightUnit: d?.weightUnit || 'g',
        length: num(d?.length) || 10,
        width: num(d?.width) || 10,
        height: num(d?.height) || 10,
      },
      original: reduceLegacy ? { ...cart, lines: items.map((it) => toLine(it, branchId, false)) } : cart,
      opened: cart,
    },
  };
}

export const toOrderEdit = (r: RawOrderForEdit, branchId: number | null) => toDocEdit('order', r, r.items ?? [], branchId);

export const toInvoiceEdit = (r: RawInvoiceForEdit, branchId: number | null) => toDocEdit('invoice', r, r.details ?? [], branchId);

const lineKey = (l: CartLine) =>
  [
    l.product.id,
    l.quantity,
    l.price,
    l.discount,
    l.note.trim(),
    l.origin?.conditionType ?? 'normal',
    l.origin?.soldExpiryDate ?? '',
    l.lineVatRate ?? '',
  ].join('|');

const sameDelivery = (a: Delivery, b: Delivery) =>
  (Object.keys(EMPTY_DELIVERY) as (keyof Delivery)[]).every((k) => (a[k] ?? '').trim() === (b[k] ?? '').trim());

const sameDiscount = (a: Discount, b: Discount) => a.type === b.type && a.value === b.value;

/** Những phần người dùng đã sửa so với đơn lúc mở. */
export function editChanges(cart: CartState, original: CartState) {
  const lines = cart.lines.length !== original.lines.length || cart.lines.some((l, i) => lineKey(l) !== lineKey(original.lines[i]));
  const changes = {
    lines,
    customer: cart.customer?.id !== original.customer?.id,
    delivery: !sameDelivery(cart.delivery, original.delivery),
    priceBook: (cart.priceBookId ?? 0) !== (original.priceBookId ?? 0),
    discount: !sameDiscount(cart.orderDiscount, original.orderDiscount),
    shipping: cart.shippingFee !== original.shippingFee,
    note: cart.note.trim() !== original.note.trim(),
    payNote: cart.payKind !== original.payKind || (cart.payKind === 'cash' && cart.cashAmount !== original.cashAmount),
    paid: cart.paidAmount > 0,
  };
  return { ...changes, any: Object.values(changes).some(Boolean) };
}

export type EditChanges = ReturnType<typeof editChanges>;

/** Lỗi trước khi lưu (thứ tự giống web). */
export function validateOrderEdit(cart: CartState, opts: { canPay: boolean; kind?: DocKind }): string | null {
  const noun = opts.kind === 'invoice' ? 'hóa đơn' : 'đơn hàng';
  if (!cart.customer) return `Vui lòng chọn khách hàng trước khi lưu ${noun}`;
  if (cart.lines.length === 0) return `Vui lòng thêm sản phẩm vào ${noun}`;
  if (!cart.payKind) return 'Vui lòng chọn phương thức thanh toán: chuyển khoản hoặc tiền mặt';
  if (cart.payKind === 'cash' && !(cart.cashAmount >= 0)) return 'Số tiền mặt không hợp lệ';
  const paid = opts.canPay ? cart.paidAmount : 0;
  if (paid > 0 && cart.payKind === 'transfer' && !cart.accountId) return 'Vui lòng chọn tài khoản nhận chuyển khoản';
  return null;
}

const toItem = (l: CartLine) => {
  // Giá đã cộng GTGT dòng; `lineVatRate` để backend nhớ lựa chọn (0 | 5).
  const saved = getSavedLinePrice(l);
  return {
    productId: l.product.id,
    quantity: l.quantity,
    quantityUnit: l.origin?.quantityUnit ?? 'base',
    conversionValueSnapshot: l.origin?.conversionValueSnapshot ?? Math.max(1, l.product.conversionValue ?? 1),
    unitPrice: saved.price,
    discount: saved.discount,
    discountRatio: 0,
    lineVatRate: saved.lineVatRate,
    note: l.note,
    conditionType: l.origin?.conditionType ?? 'normal',
    soldExpiryDate: l.origin?.soldExpiryDate ?? null,
    enabledPromotionIds: [],
  };
};

/**
 * Body cho `PUT /orders/:id`: chỉ những phần đã sửa. `confirm` chuyển đơn
 * Phiếu tạm sang Đã xác nhận (để tạo hóa đơn).
 */
export function buildOrderUpdate(cart: CartState, meta: OrderEditMeta, opts: { confirm?: boolean } = {}) {
  const c = editChanges(cart, meta.original);
  const t = cartTotals(cart);
  const percent = cart.orderDiscount.type === 'percent' && cart.orderDiscount.value > 0;
  const d = cart.delivery;
  const sendLines = c.lines && !meta.promoLocked;
  return {
    ...(c.customer && cart.customer ? { customerId: cart.customer.id } : null),
    ...(c.priceBook ? { priceBookId: cart.priceBookId ?? 0 } : null),
    // Đổi hàng thì gửi lại giảm giá để backend quy đổi % theo tiền hàng mới.
    ...(c.discount || sendLines
      ? { discountAmount: t.orderDiscount, discountRatio: percent ? Math.min(100, cart.orderDiscount.value) : 0 }
      : null),
    ...(c.shipping ? { shippingFee: t.shipping } : null),
    ...(c.note ? { description: cart.note.trim() } : null),
    ...(c.delivery || c.customer
      ? {
          delivery: {
            receiver: d.receiver.trim(),
            contactNumber: d.contactNumber.trim(),
            address: d.address.trim(),
            locationName: d.locationName || undefined,
            wardName: d.wardName || undefined,
            noteForDriver: d.noteForDriver.trim() || undefined,
            ...meta.parcel,
          },
        }
      : null),
    // App chưa áp dụng khuyến mãi: giữ đúng các dòng đang thấy trên màn hình.
    ...(sendLines ? { skipPromotions: true, items: cart.lines.map(toItem) } : null),
    ...(opts.confirm ? { orderStatus: 'confirmed' } : null),
  };
}

/** Có gì để gửi `PUT /orders/:id` không (ngoài tiền trả thêm và ghi chú thanh toán). */
export const hasOrderFields = (body: object) => Object.keys(body).length > 0;

/** Ghi chú thanh toán mới (chỉ khi đổi hình thức / số tiền mặt). */
export function editPaymentNote(cart: CartState, original: CartState): { paymentType: string; amount?: number } | null {
  if (!cart.payKind || !editChanges(cart, original).payNote) return null;
  return cart.payKind === 'cash' ? { paymentType: 'cash', amount: cart.cashAmount } : { paymentType: 'transfer' };
}

// ---------- Hóa đơn ----------

/** Dòng hàng cho `PUT /invoices/:id` (tên trường theo DTO hóa đơn). */
const toInvoiceItem = (l: CartLine) => {
  const saved = getSavedLinePrice(l);
  return {
    productId: l.product.id,
    productCode: l.product.code,
    productName: l.product.name,
    quantity: l.quantity,
    quantityUnit: l.origin?.quantityUnit ?? 'base',
    conversionValueSnapshot: l.origin?.conversionValueSnapshot ?? Math.max(1, l.product.conversionValue ?? 1),
    price: saved.price,
    discount: saved.discount,
    discountRatio: 0,
    totalPrice: getLineTotal(l),
    lineVatRate: saved.lineVatRate,
    note: l.note,
    conditionType: l.origin?.conditionType ?? 'normal',
    ...(l.origin?.soldExpiryDate ? { soldExpiryDate: l.origin.soldExpiryDate } : null),
    enabledPromotionIds: [],
  };
};

/**
 * Hóa đơn: giảm giá / bảng giá chỉ được backend lưu kèm `items` → đổi hàng,
 * giảm giá hoặc bảng giá thì gửi lại cả dòng hàng.
 */
const invoiceSendsItems = (c: EditChanges, meta: OrderEditMeta) => !meta.promoLocked && (c.lines || c.discount || c.priceBook);

/**
 * Còn dòng chưa chọn GTGT mà lần lưu này sẽ gửi lại dòng hàng → chặn (giống
 * web). Không gửi dòng hàng (chỉ sửa giao hàng, ghi chú...) thì không chặn: dòng
 * cũ giữ nguyên GTGT trống trong DB.
 */
export function lineVatEditProblem(cart: CartState, meta: OrderEditMeta): string | null {
  const c = editChanges(cart, meta.original);
  const sends = meta.kind === 'invoice' ? invoiceSendsItems(c, meta) : c.lines && !meta.promoLocked;
  if (!sends) return null;
  const missing = findLineVatMissing(cart.lines);
  return missing ? lineVatMissingMessage(missing) : null;
}

/** Hóa đơn có khuyến mãi: app không đổi giảm giá / bảng giá (sẽ làm sai khuyến mãi). */
export function invoiceEditProblem(cart: CartState, meta: OrderEditMeta): string | null {
  if (meta.kind !== 'invoice' || !meta.promoLocked) return null;
  const c = editChanges(cart, meta.original);
  if (c.discount || c.priceBook) return 'Hóa đơn có khuyến mãi: app chưa đổi được giảm giá hoặc bảng giá. Hãy sửa trên web.';
  return null;
}

/** Body cho `PUT /invoices/:id`: chỉ những phần đã sửa. */
export function buildInvoiceUpdate(cart: CartState, meta: OrderEditMeta) {
  const c = editChanges(cart, meta.original);
  const t = cartTotals(cart);
  const percent = cart.orderDiscount.type === 'percent' && cart.orderDiscount.value > 0;
  const d = cart.delivery;
  const sendItems = invoiceSendsItems(c, meta);
  return {
    ...(c.customer && cart.customer ? { customerId: cart.customer.id } : null),
    ...(c.shipping ? { shippingFee: t.shipping } : null),
    ...(c.note ? { description: cart.note.trim() } : null),
    ...(c.delivery || c.customer
      ? {
          delivery: {
            receiver: d.receiver.trim(),
            contactNumber: d.contactNumber.trim(),
            address: d.address.trim(),
            locationName: d.locationName || undefined,
            wardName: d.wardName || undefined,
            noteForDriver: d.noteForDriver.trim() || undefined,
            ...meta.parcel,
          },
        }
      : null),
    // App chưa áp dụng khuyến mãi: giữ đúng các dòng đang thấy trên màn hình.
    ...(sendItems
      ? {
          priceBookId: cart.priceBookId ?? 0,
          discountAmount: t.orderDiscount,
          discountRatio: percent ? Math.min(100, cart.orderDiscount.value) : 0,
          skipPromotions: true,
          items: cart.lines.map(toInvoiceItem),
        }
      : null),
  };
}
