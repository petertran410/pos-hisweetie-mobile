import { describe, expect, it } from '@jest/globals';
import {
  addressToDelivery,
  createCartStore,
  duplicateLine,
  EMPTY_CART,
  refreshedCustomer,
  type CustomerAddress,
  type SaleCustomer,
  type SaleProduct,
} from '../cart';

describe('removeProduct', () => {
  it('bỏ mọi dòng của sản phẩm đó, giữ hàng khác', () => {
    const store = createCartStore();
    const tea: SaleProduct = { id: 1, code: 'TRA', name: 'Trà', basePrice: 50_000 };
    const milk: SaleProduct = { id: 2, code: 'SUA', name: 'Sữa', basePrice: 30_000 };
    const s = store.getState();
    s.add(tea, 50_000, 2);
    s.add(tea, 45_000, 1); // khác giá → dòng riêng
    s.add(milk, 30_000, 3);
    store.getState().removeProduct(tea.id);
    expect(store.getState().lines.map((l) => l.product.id)).toEqual([milk.id]);
  });
});

const home: CustomerAddress = { id: 1, receiver: 'Chị Lan', contactNumber: '0900', address: '12 Lê Lợi', isDefault: true };
const lan: SaleCustomer = { id: 7, code: 'KH7', name: 'Chị Lan', contactNumber: '0900', addresses: [home] };
const moved: SaleCustomer = { ...lan, name: 'Chị Lan (Q1)', addresses: [{ ...home, address: '99 Hai Bà Trưng' }] };

describe('refreshedCustomer', () => {
  it('giao hàng còn theo địa chỉ cũ: lấy lại theo địa chỉ mới, giữ ghi chú tài xế', () => {
    const delivery = { ...addressToDelivery(lan), noteForDriver: 'Gọi trước' };
    const next = refreshedCustomer({ customer: lan, delivery }, moved);
    expect(next?.customer).toBe(moved);
    expect(next?.delivery).toMatchObject({ address: '99 Hai Bà Trưng', noteForDriver: 'Gọi trước' });
  });

  it('giao hàng đã tự sửa: giữ nguyên, chỉ thay thông tin khách', () => {
    const delivery = { ...addressToDelivery(lan), address: 'Kho chị Lan' };
    const next = refreshedCustomer({ customer: lan, delivery }, moved);
    expect(next?.customer).toBe(moved);
    expect(next?.delivery).toBe(delivery);
  });

  it('đơn đã đổi sang khách khác hoặc chưa có khách: bỏ qua', () => {
    expect(refreshedCustomer({ customer: { ...lan, id: 8 }, delivery: EMPTY_CART.delivery }, moved)).toBeNull();
    expect(refreshedCustomer({ customer: null, delivery: EMPTY_CART.delivery }, moved)).toBeNull();
  });
});

describe('duplicate (nhân bản dòng, giống web)', () => {
  const tea: SaleProduct = { id: 1, code: 'TRA', name: 'Trà', basePrice: 50_000 };
  const milk: SaleProduct = { id: 2, code: 'SUA', name: 'Sữa', basePrice: 30_000 };

  it('thêm dòng cùng sản phẩm ngay dưới dòng gốc: SL 1, giữ giá + giảm giá, ghi chú trống', () => {
    const store = createCartStore();
    const s = store.getState();
    s.add(tea, 50_000, 3);
    s.add(milk, 30_000, 1); // giỏ: [Sữa, Trà]
    const teaRow = store.getState().lines[1].rowId;
    store.getState().updateLine(teaRow, { discount: 5_000, note: 'Khách dặn' });

    const newRowId = store.getState().duplicate(teaRow);

    const lines = store.getState().lines;
    expect(lines.map((l) => l.product.id)).toEqual([milk.id, tea.id, tea.id]);
    expect(lines[2]).toMatchObject({ rowId: newRowId, quantity: 1, price: 50_000, discount: 5_000, note: '' });
    expect(newRowId).not.toBe(teaRow);
    // Dòng gốc giữ nguyên.
    expect(lines[1]).toMatchObject({ rowId: teaRow, quantity: 3, note: 'Khách dặn' });
  });

  it('chọn lại sản phẩm vẫn cộng vào dòng cũ, không đụng dòng đã nhân bản có ghi chú', () => {
    const store = createCartStore();
    store.getState().add(tea, 50_000, 1);
    const first = store.getState().lines[0].rowId;
    const second = store.getState().duplicate(first)!;
    store.getState().updateLine(second, { note: 'Tặng' });
    store.getState().add(tea, 50_000, 2);
    const byRow = new Map(store.getState().lines.map((l) => [l.rowId, l.quantity]));
    expect(byRow.get(first)).toBe(3);
    expect(byRow.get(second)).toBe(1);
  });

  it('dòng lấy từ đơn: giữ loại hàng + GTGT, bỏ quà tặng / khuyến mãi', () => {
    const copy = duplicateLine(
      {
        rowId: 'o5',
        product: tea,
        quantity: 4,
        price: 0,
        discount: 0,
        note: 'KM',
        lineVatRate: 5,
        origin: {
          conditionType: 'near_expiry',
          soldExpiryDate: '2027-01-31',
          quantityUnit: 'base',
          conversionValueSnapshot: 1,
          lineType: 'gift',
          promotionName: 'Mua 10 tặng 1',
        },
      },
      'x1',
    );
    expect(copy).toMatchObject({ rowId: 'x1', quantity: 1, note: '', lineVatRate: 5 });
    expect(copy.origin).toEqual({
      conditionType: 'near_expiry',
      soldExpiryDate: '2027-01-31',
      quantityUnit: 'base',
      conversionValueSnapshot: 1,
      lineType: 'normal',
      promotionName: null,
    });
  });

  it('dòng không còn trong giỏ: không làm gì', () => {
    const store = createCartStore();
    expect(store.getState().duplicate('khong-co')).toBeNull();
    expect(store.getState().lines).toEqual([]);
  });
});
