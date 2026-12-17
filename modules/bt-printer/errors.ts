/** Lỗi từ module (`code`) → câu báo cho nhân viên. */
const MESSAGES: Record<string, string> = {
  ERR_BT_UNAVAILABLE: 'Máy này không có Bluetooth',
  ERR_BT_PERMISSION: 'Chưa cho phép app kết nối thiết bị lân cận (Bluetooth)',
  ERR_BT_OFF: 'Bluetooth đang tắt. Bật Bluetooth rồi in lại.',
  ERR_BT_LE_ONLY: 'Máy in này chỉ có Bluetooth LE, app chưa in được',
  ERR_BT_CONNECT: 'Không kết nối được máy in. Kiểm tra máy in đã bật, ở gần và không đang nối với máy khác.',
  ERR_BT_SEND: 'Mất kết nối khi đang in. Kiểm tra máy in rồi in lại.',
  ERR_BT_PDF: 'Không đọc được phiếu in. Thử mở lại phiếu.',
};

export function btErrorMessage(e: unknown): string | null {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? (MESSAGES[code] ?? null) : null;
}
