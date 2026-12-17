import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-print', () => ({
  printAsync: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  selectPrinterAsync: jest.fn<() => Promise<{ name: string; url: string }>>(),
}));
jest.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn<() => Promise<string | null>>(),
  setItem: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));
jest.mock('@/core/http', () => ({ http: { get: jest.fn(), post: jest.fn() } }));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios', Version: 34 },
  PermissionsAndroid: {
    request: jest.fn(),
    PERMISSIONS: { BLUETOOTH_CONNECT: 'android.permission.BLUETOOTH_CONNECT' },
    RESULTS: { GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again' },
  },
}));
jest.mock('../../../../modules/bt-printer', () => ({
  ...jest.requireActual<object>('../../../../modules/bt-printer/errors'),
  BtPrinter: { pairedDevices: jest.fn(), printPdf: jest.fn() },
}));

// eslint-disable-next-line import/first
import {
  choosePrinter,
  listPairedDevices,
  loadAndroidPrinter,
  loadPrinter,
  pageCssWidth,
  pageSizePt,
  printBt,
  printDocument,
  paperLabel,
  pickTemplate,
  printToPrinter,
  renderPrint,
  loadTemplateChoice,
  rollHeightMm,
  saveTemplateChoice,
} from '../print';
// eslint-disable-next-line import/first
import { pageBox, parsePaper, shrinksOnPrinter } from '../paper';
// eslint-disable-next-line import/first
import * as Print from 'expo-print';
// eslint-disable-next-line import/first
import AsyncStorage from '@react-native-async-storage/async-storage';
// eslint-disable-next-line import/first
import { PermissionsAndroid, Platform } from 'react-native';
// eslint-disable-next-line import/first
import { http } from '@/core/http';
// eslint-disable-next-line import/first
import { BtPrinter } from '../../../../modules/bt-printer';

const bt = BtPrinter as unknown as {
  pairedDevices: jest.Mock<() => Promise<{ name: string; address: string; printer: boolean }[]>>;
  printPdf: jest.Mock<(address: string, uri: string, dots: number) => Promise<void>>;
};
const get = http.get as unknown as jest.Mock<(path: string, query?: object) => Promise<unknown>>;
const post = http.post as unknown as jest.Mock<(path: string, body?: object) => Promise<unknown>>;

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'ios';
});

describe('pageSizePt', () => {
  it('đổi khổ giấy (mm) sang point, có xoay ngang', () => {
    expect(pageSizePt('A5', false)).toEqual({ width: 420, height: 595 });
    expect(pageSizePt('A4', true)).toEqual({ width: 842, height: 595 });
  });

  it('khổ lạ thì dùng A5', () => {
    expect(pageSizePt('B5', false)).toEqual(pageSizePt('A5', false));
  });

  it('cuộn giấy nhiệt: rộng bằng vùng in (80 mm → 72 mm), trang dài, không xoay', () => {
    expect(pageSizePt('K80', false)).toEqual({ width: 204, height: 1701 });
    expect(pageSizePt('K80', true)).toEqual(pageSizePt('K80', false));
    expect(pageSizePt('K58', false).width).toBe(136);
  });
});

describe('printDocument', () => {
  it('đặt đúng khổ giấy và giữ nguyên nội dung mẫu in', () => {
    const html = printDocument({ content: '<p>PHIẾU ĐẶT HÀNG</p>', paperSize: 'A5', landscape: false });
    expect(html).toContain('@page { size: A5 portrait; margin: 8mm; }');
    expect(html).toContain('<div class="print-content"><p>PHIẾU ĐẶT HÀNG</p></div>');
    expect(html).toContain('STT');
  });

  it('cuộn giấy nhiệt: khổ theo mm, lề nhỏ', () => {
    const html = printDocument({ content: '<p>x</p>', paperSize: 'K80', landscape: false });
    expect(html).toContain('@page { size: 72mm 600mm; margin: 1.5mm; }');
    expect(pageCssWidth('K80', false)).toBe(272);
    expect(pageCssWidth('K58', false)).toBe(181);
  });
});

describe('bản xem trên màn hình (để chụp ảnh)', () => {
  it('rộng đúng bằng tờ giấy, có lề và báo chiều cao về app', () => {
    expect(pageCssWidth('A5', false)).toBe(559);
    const html = printDocument({ content: '<p>x</p>', paperSize: 'A5', landscape: false }, { screen: true });
    expect(html).toContain('content="width=559"');
    expect(html).toContain('body { padding: 8mm; background: #fff; }');
    expect(html).toContain('ReactNativeWebView.postMessage');
    // Đo lại khi nội dung đổi (ảnh tải muộn) và thu vừa khung trước khi chụp.
    expect(html).toContain('ResizeObserver');
    expect(html).toContain('window.__hsFit');
  });

  it('bản in (PDF) không kèm phần báo chiều cao', () => {
    const html = printDocument({ content: '<p>x</p>', paperSize: 'A5', landscape: false });
    expect(html).not.toContain('ReactNativeWebView');
  });
});

describe('platform-specific printing', () => {
  const printer = { name: 'Office printer', url: 'ipp://printer.local' };
  const pdf = 'file:///cache/DH001.pdf';

  it('opens Android system printing without passing an AirPrint URL', async () => {
    Platform.OS = 'android';
    await printToPrinter(pdf, printer);
    expect(Print.printAsync).toHaveBeenCalledWith({ uri: pdf });
    expect(Print.selectPrinterAsync).not.toHaveBeenCalled();
  });

  it('does not read or select an iOS printer on Android', async () => {
    Platform.OS = 'android';
    expect(await loadPrinter()).toBeNull();
    expect(await choosePrinter()).toBeNull();
    expect(AsyncStorage.getItem).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(Print.selectPrinterAsync).not.toHaveBeenCalled();
  });

  it('preserves direct AirPrint printing on iOS', async () => {
    await printToPrinter(pdf, printer);
    expect(Print.printAsync).toHaveBeenCalledWith({ uri: pdf, printerUrl: printer.url });
  });

  it('preserves selecting and saving the iOS printer', async () => {
    jest.mocked(Print.selectPrinterAsync).mockResolvedValueOnce(printer);
    expect(await choosePrinter()).toEqual(printer);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('hs_printer', JSON.stringify(printer));
  });

  it('keeps a rejected Android print request catchable', async () => {
    Platform.OS = 'android';
    jest.mocked(Print.printAsync).mockRejectedValueOnce(new Error('Print service unavailable'));
    await expect(printToPrinter(pdf)).rejects.toThrow('Print service unavailable');
  });
});

describe('khổ giấy của mẫu (giống web)', () => {
  it('đọc A4/A5/A6, giấy cuộn K<n>, khổ tự nhập rộng x cao', () => {
    expect(parsePaper('a6')).toMatchObject({ code: 'A6', roll: false, width: 105, height: 148, margin: 5 });
    expect(parsePaper('K76')).toMatchObject({ code: 'K76', roll: true, width: 76, height: null });
    expect(parsePaper('100x150')).toMatchObject({ code: '100x150', roll: false, width: 100, height: 150, margin: 7 });
    expect(parsePaper('50X30')).toMatchObject({ code: '50x30', margin: 2 });
  });

  it('trống / khổ lạ / số ngoài giới hạn → A5', () => {
    for (const raw of [null, '', 'B5', 'K10', 'K500', '5x5', 'abc']) expect(parsePaper(raw).code).toBe('A5');
  });

  it('nhãn khổ giấy', () => {
    expect(paperLabel('K80')).toBe('Giấy cuộn 80 mm');
    expect(paperLabel('K58')).toBe('Giấy cuộn 58 mm');
    expect(paperLabel('A5')).toBe('A5 · 148 × 210 mm');
    expect(paperLabel('100x150')).toBe('100 × 150 mm');
  });

  it('giấy cuộn: rộng bằng vùng in, dài theo phiếu đã đo', () => {
    expect(pageBox('K80', false)).toEqual({ width: 72, height: 600, marginX: 1.5, marginY: 1.5 });
    expect(pageBox('K58', true, { rollHeight: 120.2 })).toEqual({ width: 48, height: 121, marginX: 1.5, marginY: 1.5 });
    expect(rollHeightMm(0)).toBeUndefined();
    expect(rollHeightMm(378)).toBeCloseTo(103, 0);
  });

  it('máy in nhiệt rộng hơn mẫu: giữ cỡ mẫu, đặt giữa cuộn giấy', () => {
    // Mẫu 58 mm trên máy 80 mm: trang 72 mm, nội dung vẫn rộng 45 mm ở giữa
    const box = pageBox('K58', false, { hostWidth: 72 });
    expect(box).toEqual({ width: 72, height: 600, marginX: 13.5, marginY: 1.5 });
    expect(box.width - 2 * box.marginX).toBe(45);
    const html = printDocument({ content: '<p>x</p>', paperSize: 'K58', landscape: false }, { hostWidth: 72 });
    expect(html).toContain('@page { size: 72mm 600mm; margin: 1.5mm 13.5mm; }');
  });

  it('mẫu rộng hơn máy in nhiệt thì báo sẽ in thu nhỏ', () => {
    expect(shrinksOnPrinter('A5', false, 48)).toBe(true);
    expect(shrinksOnPrinter('K80', false, 48)).toBe(true);
    expect(shrinksOnPrinter('K58', false, 48)).toBe(false);
    expect(shrinksOnPrinter('K58', false, 72)).toBe(false);
  });

  it('khổ tự nhập: trang đúng mm, có xoay ngang', () => {
    expect(pageSizePt('100x150', false)).toEqual({ width: 283, height: 425 });
    expect(pageSizePt('100x150', true)).toEqual({ width: 425, height: 283 });
    const html = printDocument({ content: '<p>x</p>', paperSize: '100x150', landscape: false });
    expect(html).toContain('@page { size: 100mm 150mm; margin: 7mm; }');
  });
});

describe('renderPrint: khổ in luôn theo mẫu', () => {
  const templates = [
    { id: 1, isDefault: true, paperSize: 'A5', orientation: 'portrait' },
    { id: 2, paperSize: 'k80', orientation: 'landscape' },
  ];

  beforeEach(() => {
    post.mockResolvedValue({ content: '<p>x</p>' });
  });

  it('in ra máy in nhiệt: ưu tiên mẫu cùng khổ, không xoay', async () => {
    get.mockResolvedValue(templates);
    expect(await renderPrint('invoice', 9, { thermal: 'K80' })).toEqual({
      templateId: 2,
      content: '<p>x</p>',
      paperSize: 'K80',
      landscape: false,
    });
    expect(post).toHaveBeenCalledWith('/print-templates/preview', { templateId: 2, entityId: 9 });
  });

  it('không có mẫu cùng khổ: dùng mẫu mặc định, giữ khổ của mẫu', async () => {
    get.mockResolvedValue(templates);
    expect(await renderPrint('invoice', 9, { thermal: 'K58' })).toMatchObject({ templateId: 1, paperSize: 'A5', landscape: false });
    expect(post).toHaveBeenCalledWith('/print-templates/preview', { templateId: 1, entityId: 9 });
  });

  it('không in máy in nhiệt: mẫu giấy cuộn vẫn in đúng khổ cuộn', async () => {
    get.mockResolvedValue([{ id: 3, isDefault: true, paperSize: 'K80' }]);
    expect(await renderPrint('order', 9)).toMatchObject({ paperSize: 'K80', landscape: false });
  });

  it('mẫu người dùng chọn giữ khổ của mẫu kể cả khi in máy in nhiệt', async () => {
    get.mockResolvedValue(templates);
    expect(await renderPrint('invoice', 9, { templateId: 1, thermal: 'K80' })).toMatchObject({ templateId: 1, paperSize: 'A5' });
  });

  it('mẫu khổ tự nhập', async () => {
    get.mockResolvedValue([{ id: 4, isDefault: true, paperSize: '100x150', orientation: 'landscape' }]);
    expect(await renderPrint('order', 9)).toMatchObject({ paperSize: '100x150', landscape: true });
  });
});

describe('chọn mẫu in', () => {
  const templates = [
    { id: 1, name: 'Hóa đơn A5', isDefault: true, paperSize: 'A5' },
    { id: 2, name: 'Hóa đơn K80', paperSize: 'K80' },
    { id: 3, name: 'Hóa đơn A4' },
  ];

  it('mẫu đã chọn → mẫu cùng khổ cuộn giấy → mẫu mặc định', () => {
    expect(pickTemplate(templates, { templateId: 3 }).id).toBe(3);
    expect(pickTemplate(templates, { thermal: 'K80' }).id).toBe(2);
    expect(pickTemplate(templates, {}).id).toBe(1);
  });

  it('mẫu đã chọn bị tắt / xóa thì quay về cách tự chọn', () => {
    expect(pickTemplate(templates, { templateId: 99, thermal: 'K80' }).id).toBe(2);
    expect(pickTemplate([{ id: 5 }, { id: 6 }], { templateId: 99 }).id).toBe(5);
  });

  it('nhớ mẫu đã chọn theo loại phiếu', async () => {
    await saveTemplateChoice('invoice', 2);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('hs_print_template_invoice', '2');
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('2');
    expect(await loadTemplateChoice('invoice')).toBe(2);
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(null);
    expect(await loadTemplateChoice('order')).toBeNull();
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('abc');
    expect(await loadTemplateChoice('order')).toBeNull();
  });
});

describe('Android: máy in Bluetooth', () => {
  const target = { type: 'bt' as const, name: 'dPosDM01', address: '00:11:22:33:44:55', paper: 'K80' as const };

  beforeEach(() => {
    Platform.OS = 'android';
    jest.mocked(PermissionsAndroid.request).mockResolvedValue('granted');
  });

  it('đọc máy in đã lưu; dữ liệu hỏng thì coi như chưa chọn', async () => {
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify(target));
    expect(await loadAndroidPrinter()).toEqual(target);
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify({ type: 'system' }));
    expect(await loadAndroidPrinter()).toEqual({ type: 'system' });
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify({ ...target, paper: 'A4' }));
    expect(await loadAndroidPrinter()).toBeNull();
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('{oops');
    expect(await loadAndroidPrinter()).toBeNull();
  });

  it('iOS không dùng máy in Bluetooth', async () => {
    Platform.OS = 'ios';
    expect(await loadAndroidPrinter()).toBeNull();
    expect(AsyncStorage.getItem).not.toHaveBeenCalled();
  });

  it('máy tự báo là máy in xếp trước', async () => {
    bt.pairedDevices.mockResolvedValueOnce([
      { name: 'Tai nghe', address: 'A', printer: false },
      { name: 'dPosDM01', address: 'B', printer: true },
    ]);
    expect((await listPairedDevices()).map((d) => d.address)).toEqual(['B', 'A']);
  });

  it('gửi PDF với bề ngang đầu in theo khổ giấy', async () => {
    bt.printPdf.mockResolvedValueOnce(undefined);
    await printBt(target, 'file:///cache/HD1.pdf');
    expect(bt.printPdf).toHaveBeenCalledWith(target.address, 'file:///cache/HD1.pdf', 576);
    bt.printPdf.mockResolvedValueOnce(undefined);
    await printBt({ ...target, paper: 'K58' }, 'file:///cache/HD1.pdf');
    expect(bt.printPdf).toHaveBeenLastCalledWith(target.address, 'file:///cache/HD1.pdf', 384);
  });

  it('lỗi của module → câu tiếng Việt', async () => {
    bt.printPdf.mockRejectedValueOnce(Object.assign(new Error('Call to function rejected'), { code: 'ERR_BT_OFF' }));
    await expect(printBt(target, 'file:///x.pdf')).rejects.toThrow('Bluetooth đang tắt. Bật Bluetooth rồi in lại.');
  });

  it('chưa cho phép thiết bị lân cận thì không gọi máy in', async () => {
    jest.mocked(PermissionsAndroid.request).mockResolvedValueOnce('denied');
    await expect(printBt(target, 'file:///x.pdf')).rejects.toThrow('Chưa cho phép');
    expect(bt.printPdf).not.toHaveBeenCalled();
  });
});
