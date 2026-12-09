import { describe, expect, it } from '@jest/globals';
import {
  findLineVatMissing,
  fromSavedLinePrice,
  getLineListPrice,
  getLineReducedPrice,
  getLineTotal,
  getLineUnitPrice,
  getSavedLinePrice,
  sumLineTotals,
  toNetUnitPrice,
  type LineVatLine,
} from '../lineVat';

const vatProduct = { code: 'SP007601', name: 'Hàng GTGT' };
const other = { code: 'SP007485', name: 'Hàng thường' };

const line = (patch: Partial<LineVatLine> = {}): LineVatLine => ({
  product: vatProduct,
  price: 140_000,
  discount: 0,
  quantity: 1,
  ...patch,
});

describe('GTGT dòng SP007601', () => {
  it('0% giữ nguyên, 5% cộng thêm 5% vào đơn giá và thành tiền', () => {
    expect(getLineUnitPrice(line({ lineVatRate: 0 }))).toBe(140_000);
    expect(getLineUnitPrice(line({ lineVatRate: 5 }))).toBe(147_000);
    expect(getLineTotal(line({ lineVatRate: 5, quantity: 2 }))).toBe(294_000);
    expect(getSavedLinePrice(line({ lineVatRate: 5 }))).toEqual({ price: 147_000, discount: 0, lineVatRate: 5 });
  });

  it('dòng mới chưa chọn GTGT bị bắt chọn; sản phẩm khác và quà khuyến mãi thì không', () => {
    expect(findLineVatMissing([line()])).toBeDefined();
    expect(findLineVatMissing([line({ lineVatRate: 0 })])).toBeUndefined();
    expect(findLineVatMissing([line({ product: other })])).toBeUndefined();
    expect(findLineVatMissing([line({ origin: { lineType: 'gift' } })])).toBeUndefined();
  });

  it('sản phẩm khác không bị cộng GTGT dù có lineVatRate', () => {
    expect(getSavedLinePrice(line({ product: other, lineVatRate: 5 }))).toEqual({ price: 140_000, discount: 0, lineVatRate: 0 });
  });

  it('gõ đơn giá đã gồm GTGT → lưu xuống đúng số đã gõ', () => {
    const l = line({ lineVatRate: 5 });
    const net = toNetUnitPrice(l, 135_000);
    expect(getSavedLinePrice({ ...l, price: net }).price).toBe(135_000);
  });

  it('mở lại dòng đã lưu 5% → bóc GTGT ra, không phải dòng cũ', () => {
    const r = fromSavedLinePrice({ product: vatProduct, price: 116_666.67, discount: 0, lineVatRate: '5.00' }, { reduceLegacy: true });
    expect(r).toEqual({ price: 111_111.11, discount: 0, lineVatRate: 5 });
  });
});

describe('Bóc 8% VAT dòng chứng từ cũ (lineVatRate NULL): ÷ 1,08, không phải × 0,92', () => {
  it('120,000 → 111,111.11, chọn 5% thì lưu 116,666.67', () => {
    const r = fromSavedLinePrice({ product: vatProduct, price: 120_000, discount: 0, lineVatRate: null }, { reduceLegacy: true });
    expect(r).toEqual({ price: 111_111.11, discount: 0, legacyLine: true, listPrice: 120_000 });
    const l = line({ ...r, lineVatRate: 5 });
    expect(getSavedLinePrice(l)).toEqual({ price: 116_666.67, discount: 0, lineVatRate: 5 });
    expect(getLineListPrice(l)).toBe(120_000);
    expect(getLineReducedPrice(l)).toBe(111_111.11);
  });

  it('bóc cả giảm giá: 120,000 giảm 10,000 → 111,111.11 giảm 9,259.26', () => {
    const r = fromSavedLinePrice({ product: vatProduct, price: 120_000, discount: 10_000 }, { reduceLegacy: true });
    expect(r.price).toBe(111_111.11);
    expect(r.discount).toBe(9_259.26);
    expect(getLineUnitPrice(line({ ...r, lineVatRate: 0 }))).toBe(101_851.85);
  });

  it('dòng không gửi lại được thì giữ nguyên giá, không đánh dấu dòng cũ', () => {
    const r = fromSavedLinePrice({ product: vatProduct, price: 120_000, discount: 0, lineVatRate: null }, { reduceLegacy: false });
    expect(r).toEqual({ price: 120_000, discount: 0, lineVatRate: undefined });
  });

  it('tiền giữ tối đa 2 số lẻ, không dính lỗi số thực', () => {
    // 111,111.11 × 3 trong JS = 333333.32999999996 → phải ra 333,333.33.
    expect(getLineTotal(line({ price: 111_111.11, lineVatRate: 0, quantity: 3 }))).toBe(333_333.33);
    // 116,666.67 × 30 = 3,500,000.10 (giá đã gồm 5%).
    expect(getLineTotal(line({ price: 111_111.11, lineVatRate: 5, quantity: 30 }))).toBe(3_500_000.1);
    const lines = [line({ price: 0.1, lineVatRate: 0 }), line({ price: 0.2, lineVatRate: 0 })];
    expect(sumLineTotals(lines)).toBe(0.3);
  });

  it('sản phẩm khác có NULL cũng không bị bóc', () => {
    const r = fromSavedLinePrice({ product: other, price: 120_000, discount: 0, lineVatRate: null }, { reduceLegacy: true });
    expect(r).toEqual({ price: 120_000, discount: 0, lineVatRate: 0 });
  });
});
