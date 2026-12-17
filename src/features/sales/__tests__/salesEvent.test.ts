import { describe, expect, it } from '@jest/globals';
import type { CartLine } from '../cart';
import { eventStockProblem, sellingByProduct, type EventStock } from '../salesEventRules';

const line = (id: number, quantity: number, code = `SP${id}`): CartLine => ({
  rowId: `${id}-${quantity}-${Math.random()}`,
  product: { id, code, name: `Bánh ${id}`, basePrice: 0 },
  quantity,
  price: 0,
  discount: 0,
  note: '',
});

const stock = (rows: [number, number, number][]): EventStock =>
  new Map(
    rows.map(([productId, received, remaining]) => [
      productId,
      { productId, productCode: `SP${productId}`, productName: `Bánh ${productId}`, received, sold: 0, reserved: 0, remaining },
    ]),
  );

describe('sellingByProduct', () => {
  it('cộng mọi dòng của cùng sản phẩm', () => {
    expect(sellingByProduct([line(1, 2), line(1, 3), line(2, 1)])).toEqual(
      new Map([
        [1, 5],
        [2, 1],
      ]),
    );
  });
});

describe('eventStockProblem', () => {
  it('đủ tồn phiếu → hợp lệ', () => {
    expect(eventStockProblem([line(1, 2), line(1, 1)], stock([[1, 10, 3]]))).toBeNull();
  });

  it('vượt tồn → nêu SP, còn và đang bán (cộng nhiều dòng)', () => {
    expect(eventStockProblem([line(1, 2), line(1, 2)], stock([[1, 10, 3]]))).toBe(
      'Vượt tồn phiếu sự kiện — SP1 Bánh 1: còn 3, đang bán 4',
    );
  });

  it('SP ngoài hàng nguồn → báo không có trong hàng nguồn', () => {
    expect(eventStockProblem([line(8, 1)], stock([[1, 10, 3]]))).toBe(
      'Không có trong hàng nguồn của sự kiện (phiếu chuyển / hóa đơn): SP8 Bánh 8',
    );
  });

  it('tồn âm hiện là còn 0', () => {
    expect(eventStockProblem([line(1, 1)], stock([[1, 5, -2]]))).toContain('còn 0, đang bán 1');
  });
});
