import { describe, expect, it } from '@jest/globals';
import { canPrintDoc } from '../../print/perms';
import { isAdminRole } from '@/core/can';
import { docLinePerms, ownsDoc } from '../model';

describe('chứng từ của nhân viên khác (cờ "chỉ xem dữ liệu của mình")', () => {
  const own = { id: 7, canViewOtherStaffData: false };
  const all = { id: 7, canViewOtherStaffData: true };

  it('tắt cờ: chỉ mở được chứng từ mình tạo', () => {
    expect(ownsDoc(own, 7)).toBe(true);
    expect(ownsDoc(own, 8)).toBe(false);
    expect(ownsDoc(own, null)).toBe(false);
  });

  it('bật cờ: mở được mọi chứng từ; chưa đăng nhập thì không', () => {
    expect(ownsDoc(all, 8)).toBe(true);
    expect(ownsDoc(null, 7)).toBe(false);
  });
});

describe('quyền in phiếu', () => {
  it('cần quyền in đúng loại + quyền xem mẫu in', () => {
    const user = { roles: [], permissions: ['invoices:print', 'print_templates:view'] };
    expect(canPrintDoc(user, 'invoice')).toBe(true);
    expect(canPrintDoc(user, 'order')).toBe(false);
    expect(canPrintDoc({ roles: [], permissions: ['invoices:print'] }, 'invoice')).toBe(false);
    expect(canPrintDoc({ roles: ['Super Admin'], permissions: [] }, 'order')).toBe(true);
  });
});

describe('Admin (lợi nhuận trên Tổng quan)', () => {
  it('chỉ Admin, Super Admin', () => {
    expect(isAdminRole({ roles: ['Admin'] })).toBe(true);
    expect(isAdminRole({ roles: ['Super Admin'] })).toBe(true);
    expect(isAdminRole({ roles: ['Sale'], permissions: ['dashboard:view'] })).toBe(false);
    expect(isAdminRole(null)).toBe(false);
  });
});

describe('docLinePerms', () => {
  const withCustomer = { customer: { id: 7 } };
  const seller = { permissions: ['pos_price:update', 'orders:view', 'products:view'] };

  it('được sửa giá + xem đơn hàng + chứng từ có khách: xem được lịch sử giá', () => {
    expect(docLinePerms(seller, withCustomer)).toEqual({ history: true, product: true });
  });

  it('thiếu quyền sửa giá hoặc xem đơn hàng: ẩn lịch sử giá, vẫn mở được hàng hóa', () => {
    expect(docLinePerms({ permissions: ['orders:view', 'products:view'] }, withCustomer)).toEqual({ history: false, product: true });
    expect(docLinePerms({ permissions: ['pos_price:update', 'products:view'] }, withCustomer).history).toBe(false);
  });

  it('chứng từ không có khách (hoặc khách không có id): không có lịch sử giá', () => {
    expect(docLinePerms(seller, { customer: null }).history).toBe(false);
    expect(docLinePerms(seller, { customer: {} }).history).toBe(false);
  });

  it('không có quyền nào: dòng hàng không bấm được', () => {
    expect(docLinePerms({ permissions: [] }, withCustomer)).toEqual({ history: false, product: false });
  });
});
