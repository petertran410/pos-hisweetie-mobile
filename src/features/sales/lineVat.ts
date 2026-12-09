/**
 * GTGT chọn theo từng dòng hàng (hiện chỉ SP007601), giống trang Bán hàng
 * trên web (`pos-hisweetie/lib/utils/line-vat.ts`). 5% là phần CỘNG THÊM vào
 * thành tiền của dòng.
 *
 * Cách lưu:
 *  - Trong giỏ `price`/`discount` luôn là giá CHƯA cộng GTGT → đổi bảng giá hay
 *    sửa giá tay thì GTGT vẫn cộng đúng trên giá mới.
 *  - Khi lưu, đơn giá + giảm giá được nhân (1 + GTGT) → backend vẫn tính
 *    thành tiền = (đơn giá − giảm giá) × SL như cũ. `lineVatRate` chỉ để nhớ
 *    lựa chọn, mở lại thì bóc GTGT ra.
 *  - Dòng mới để TRỐNG (`lineVatRate` undefined) → bắt người bán chọn 0% hoặc
 *    5% trước khi lưu/tạo.
 *  - Đơn giá hiển thị đã gồm GTGT để đơn giá × SL = thành tiền.
 *
 * Bóc VAT 8% (giá ÷ 1,08 — KHÔNG phải × 0,92) CHỈ cho chứng từ CŨ: `lineVatRate`
 * NULL trong DB = dòng lập trước quy tắc mới, giá đã gồm 8% VAT. Mở ra sửa thì
 * bóc 8% khỏi đơn giá + giảm giá một lần (120,000 → 111,111.11) và bắt chọn
 * GTGT; lưu xong dòng có số 0/5 nên không bao giờ bóc lại.
 */
export const LINE_VAT_PRODUCT_CODES = ['SP007601'];

export const LINE_VAT_OPTIONS: { value: '0' | '5'; label: string }[] = [
  { value: '0', label: '0%' },
  { value: '5', label: '5%' },
];

/** % VAT đã gồm trong giá của dòng chứng từ cũ. */
export const LINE_PRICE_REDUCTION_PERCENT = 8;

type LineVatProduct = { code?: string | null; name?: string | null } | null | undefined;

/** Phần dòng giỏ cần để tính GTGT (khớp `CartLine`). */
export interface LineVatLine {
  product: { code?: string | null; name?: string | null };
  price: number;
  discount: number;
  quantity: number;
  /** undefined = chưa chọn. */
  lineVatRate?: number;
  /** Dòng của chứng từ cũ đã được bóc 8% VAT trong giỏ. */
  legacyLine?: boolean;
  /** Giá cũ (đơn giá đã lưu, đã gồm 8% VAT). */
  listPrice?: number;
  origin?: { lineType?: string | null } | null;
}

/** Dòng hàng như backend trả về (giá đã gồm GTGT). */
export interface SavedLineVat {
  product: LineVatProduct;
  price: number;
  discount: number;
  lineVatRate?: number | string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Làm tròn tiền 2 số thập phân (tiền POS giữ tối đa 2 số lẻ, giống web). */
export const roundMoney = round2;

export const isLineVatProduct = (product: LineVatProduct): boolean =>
  LINE_VAT_PRODUCT_CODES.includes(String(product?.code ?? ''));

/** Dòng này có được chọn GTGT không (đúng mã SP, không phải dòng khuyến mãi). */
export const canChooseLineVat = (line: LineVatLine): boolean =>
  isLineVatProduct(line.product) && (line.origin?.lineType ?? 'normal') === 'normal';

/** Dòng chứng từ cũ đã bóc 8% VAT → hiện "giá cũ → trước VAT 8%". */
export const canReduceLinePrice = (line: LineVatLine): boolean => canChooseLineVat(line) && !!line.legacyLine;

/**
 * Bóc 8% VAT khỏi số tiền đã gồm VAT: ÷ 1,08, làm tròn 2 số lẻ (120,000 → 111,111.11),
 * nếu SP thuộc diện áp dụng. KHÔNG dùng × 0,92: giá cũ là giá SAU VAT.
 */
export const applyLinePriceReduction = (product: LineVatProduct, amount: number): number =>
  isLineVatProduct(product) ? round2(amount / (1 + LINE_PRICE_REDUCTION_PERCENT / 100)) : amount;

/** Dòng chứng từ cũ → bóc 8% VAT khỏi cả đơn giá và giảm giá (÷ 1,08). */
export const applyLegacyReduction = (line: Pick<LineVatLine, 'product' | 'price' | 'discount'>) => ({
  price: applyLinePriceReduction(line.product, line.price),
  discount: applyLinePriceReduction(line.product, line.discount),
});

/** Giá cũ (đã gồm 8% VAT) để hiển thị; null nếu không phải dòng cũ. */
export const getLineListPrice = (line: LineVatLine): number | null =>
  canReduceLinePrice(line) ? (line.listPrice ?? null) : null;

/** Giá cũ ÷ 1,08 = giá trước VAT 8% (sửa tay đơn giá không đổi số này). */
export const getLineReducedPrice = (line: LineVatLine): number | null => {
  const list = getLineListPrice(line);
  return list == null ? null : applyLinePriceReduction(line.product, list);
};

/** % GTGT đang áp cho dòng (0 nếu không được chọn hoặc chưa chọn). */
export const getLineVatRate = (line: LineVatLine): number => (canChooseLineVat(line) ? Number(line.lineVatRate) || 0 : 0);

/** Dòng bắt buộc chọn GTGT nhưng chưa chọn. */
export const isLineVatMissing = (line: LineVatLine): boolean => canChooseLineVat(line) && line.lineVatRate == null;

/** Dòng đầu tiên chưa chọn GTGT (để chặn lưu/tạo). */
export const findLineVatMissing = <T extends LineVatLine>(lines: T[]): T | undefined => lines.find(isLineVatMissing);

/** Câu báo thiếu GTGT (giống web). */
export const lineVatMissingMessage = (line: LineVatLine): string =>
  `Vui lòng chọn GTGT (0% hoặc 5%) cho sản phẩm ${line.product.code ?? ''} - ${line.product.name ?? ''} trước khi lưu.`;

export const addLineVat = (amount: number, rate: number): number => (rate ? round2(amount * (1 + rate / 100)) : amount);

export const removeLineVat = (amount: number, rate: number): number => (rate ? round2(amount / (1 + rate / 100)) : amount);

/** Đơn giá + giảm giá (đã cộng GTGT) gửi lên backend, kèm % GTGT để backend ghi nhớ. */
export const getSavedLinePrice = (line: LineVatLine) => {
  const lineVatRate = getLineVatRate(line);
  return {
    price: addLineVat(line.price, lineVatRate),
    discount: addLineVat(line.discount, lineVatRate),
    lineVatRate,
  };
};

/** Đơn giá hiển thị = giá đã trừ giảm giá, ĐÃ GỒM GTGT dòng. */
export const getLineUnitPrice = (line: LineVatLine): number => {
  const saved = getSavedLinePrice(line);
  return round2(saved.price - saved.discount);
};

/**
 * Thành tiền dòng gửi backend = (đơn giá − giảm giá, đã gồm GTGT) × SL, làm tròn
 * 2 số lẻ — y hệt web (`getSavedLineTotal`), để cùng 1 hóa đơn lưu từ web hay app
 * ra cùng số tiền.
 */
export const getLineTotal = (line: LineVatLine): number => round2(getLineUnitPrice(line) * line.quantity);

/** Tổng tiền hàng (cộng thành tiền từng dòng), làm tròn 2 số lẻ. */
export const sumLineTotals = (lines: LineVatLine[]): number =>
  round2(lines.reduce((sum, line) => sum + getLineTotal(line), 0));

/** Đơn giá người dùng gõ (đã gồm GTGT) → giá chưa GTGT để ghi vào giỏ. */
export const toNetUnitPrice = (line: LineVatLine, typedGross: number): number =>
  removeLineVat(typedGross, getLineVatRate(line));

/**
 * Dòng đơn/HĐ đã lưu → giá chưa GTGT cho giỏ + % GTGT đã chọn.
 * SP áp dụng mà `lineVatRate` NULL = dòng chứng từ cũ:
 *  - `reduceLegacy`: bóc 8% VAT (÷ 1,08) khỏi đơn giá + giảm giá, đánh dấu `legacyLine` và
 *    nhớ giá cũ (`listPrice`); GTGT để trống bắt chọn.
 *  - không `reduceLegacy` (dòng hàng không gửi lại được): giữ nguyên giá đã lưu,
 *    GTGT để trống.
 */
export function fromSavedLinePrice(
  line: SavedLineVat,
  opts: { reduceLegacy: boolean },
): { price: number; discount: number; lineVatRate?: number; legacyLine?: boolean; listPrice?: number } {
  const price = Number(line.price) || 0;
  const discount = Number(line.discount) || 0;
  if (line.lineVatRate == null && isLineVatProduct(line.product)) {
    if (!opts.reduceLegacy) return { price, discount, lineVatRate: undefined };
    return { ...applyLegacyReduction({ product: line.product ?? {}, price, discount }), legacyLine: true, listPrice: price };
  }
  const lineVatRate = Number(line.lineVatRate) || 0;
  return { price: removeLineVat(price, lineVatRate), discount: removeLineVat(discount, lineVatRate), lineVatRate };
}
