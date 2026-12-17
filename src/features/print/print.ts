import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { PermissionsAndroid, Platform } from 'react-native';
import { http } from '@/core/http';
import { btErrorMessage, BtPrinter, type PairedDevice } from '../../../modules/bt-printer';
import { pageBox, paperLabel, parsePaper, type PageBox } from './paper';

export { paperLabel };

export type PrintKind = 'invoice' | 'order';

/** Mẫu in đang bật của 1 loại phiếu (tạo ở web: Cài đặt › In ấn). */
export interface PrintTemplate {
  id: number;
  name?: string | null;
  isDefault?: boolean;
  paperSize?: string | null;
  orientation?: string | null;
}

export interface RenderedPrint {
  /** Mẫu đã dùng. */
  templateId: number;
  content: string;
  paperSize: string;
  landscape: boolean;
}

/** Phần dựng trang in: nội dung + khổ giấy. */
export type PrintPage = Pick<RenderedPrint, 'content' | 'paperSize' | 'landscape'>;

/** Khổ cuộn giấy của máy in nhiệt Bluetooth (chọn khi thêm máy in). */
export type ThermalPaper = 'K80' | 'K58';

/** Bề ngang vùng in (mm) của máy in nhiệt: cuộn 80 mm in 72 mm, cuộn 58 mm in 48 mm. */
export const THERMAL_WIDTH_MM: Record<ThermalPaper, number> = { K80: 72, K58: 48 };

/** Khổ giấy của mẫu đã chuẩn hóa (A5, K80, 100x150…); mẫu cũ không có / khổ lạ → A5. */
export const templatePaper = (t: PrintTemplate) => parsePaper(t.paperSize).code;

export async function listTemplates(kind: PrintKind): Promise<PrintTemplate[]> {
  const templates = await http.get<PrintTemplate[]>('/print-templates', { templateFor: kind, isActive: true });
  if (!templates?.length) throw new Error('Chưa có mẫu in cho loại phiếu này');
  return templates;
}

/**
 * Mẫu dùng để in: mẫu người dùng đã chọn (nếu còn bật) → in máy in nhiệt thì mẫu
 * cùng khổ cuộn giấy → mẫu mặc định → mẫu đầu tiên. Khổ giấy luôn theo mẫu.
 */
export function pickTemplate(
  templates: PrintTemplate[],
  opts: { templateId?: number | null; thermal?: ThermalPaper } = {},
): PrintTemplate {
  return (
    (opts.templateId ? templates.find((t) => t.id === opts.templateId) : undefined) ??
    (opts.thermal ? templates.find((t) => templatePaper(t) === opts.thermal) : undefined) ??
    templates.find((t) => t.isDefault) ??
    templates[0]
  );
}

/**
 * Nội dung in (HTML) của phiếu theo mẫu, kèm khổ giấy CỦA MẪU: máy in nào cũng
 * nhận đúng khổ này (giấy cuộn 58 mm in ra 58 mm, A5 in ra A5…).
 */
export async function renderTemplate(template: PrintTemplate, entityId: number): Promise<RenderedPrint> {
  const preview = await http.post<{ content?: string }>('/print-templates/preview', {
    templateId: template.id,
    entityId,
  });
  if (!preview?.content) throw new Error('Không tạo được nội dung in');
  const paper = parsePaper(template.paperSize);
  return {
    templateId: template.id,
    content: preview.content,
    paperSize: paper.code,
    landscape: !paper.roll && template.orientation === 'landscape',
  };
}

/** Lấy danh sách mẫu, chọn mẫu (`pickTemplate`) rồi dựng nội dung in. */
export async function renderPrint(
  kind: PrintKind,
  entityId: number,
  opts: { templateId?: number | null; thermal?: ThermalPaper } = {},
): Promise<RenderedPrint> {
  return renderTemplate(pickTemplate(await listTemplates(kind), opts), entityId);
}

// ---------- Mẫu đã chọn (nhớ theo loại phiếu) ----------

const templateKey = (kind: PrintKind) => `hs_print_template_${kind}`;

export async function loadTemplateChoice(kind: PrintKind): Promise<number | null> {
  try {
    const id = Number(await AsyncStorage.getItem(templateKey(kind)));
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export async function saveTemplateChoice(kind: PrintKind, templateId: number): Promise<void> {
  await AsyncStorage.setItem(templateKey(kind), String(templateId)).catch(() => {});
}

const PT_PER_MM = 72 / 25.4;
const PX_PER_MM = 96 / 25.4;

/** Trang in: máy in nhiệt đang in (`hostWidth`, mm) và chiều dài phiếu giấy cuộn (`rollHeight`, mm). */
export interface PageOptions {
  hostWidth?: number;
  rollHeight?: number;
}

/** Kích thước trang (point, 72/inch) theo khổ giấy của mẫu; khổ lạ → A5. */
export function pageSizePt(paperSize: string, landscape: boolean, opts: PageOptions = {}): { width: number; height: number } {
  const { width, height } = pageBox(paperSize, landscape, opts);
  return { width: Math.round(width * PT_PER_MM), height: Math.round(height * PT_PER_MM) };
}

/** Chiều dài phiếu (mm) từ chiều cao bản xem (px CSS, đã gồm lề), +3 mm cho khỏi tràn sang trang 2. */
export const rollHeightMm = (docHeightPx: number) => (docHeightPx > 0 ? docHeightPx / PX_PER_MM + 3 : undefined);

const mm = (n: number) => `${Math.round(n * 100) / 100}mm`;
/** "8mm" khi 4 lề bằng nhau, "1.5mm 13.5mm" khi khác. */
const marginCss = (b: PageBox) => (b.marginX === b.marginY ? mm(b.marginY) : `${mm(b.marginY)} ${mm(b.marginX)}`);

/**
 * Thêm cột STT vào bảng hàng (giống web: mẫu in lưu sẵn không có cột này).
 * Chạy ngay trong trang in trước khi dựng PDF.
 */
const SERIAL_COLUMN_SCRIPT = `(function () {
  var GROUPS = [["san pham","ten hang","hang hoa","ma hang"],["don gia"],["so luong","sl"],["don vi","dvt"],["thanh tien"]];
  function norm(v) { return (v || "").toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/\\s+/g, " ").trim(); }
  function cells(row) { return Array.prototype.filter.call(row.children, function (c) { return c.tagName === "TD" || c.tagName === "TH"; }); }
  function serial(src, value) {
    var c = document.createElement(src.tagName.toLowerCase());
    c.textContent = value;
    c.style.cssText = "width:1%;min-width:0;max-width:1%;padding-left:4px;padding-right:4px;text-align:center;white-space:nowrap;font-size:10px;";
    return c;
  }
  var tables = document.querySelectorAll(".print-content table");
  for (var t = 0; t < tables.length; t++) {
    var table = tables[t];
    var rows = Array.prototype.filter.call(table.querySelectorAll("tr"), function (r) { return r.closest("table") === table; });
    var header = null;
    for (var i = 0; i < rows.length; i++) {
      var cs = cells(rows[i]);
      if (cs.length < 3) continue;
      var text = norm(rows[i].textContent);
      var hits = GROUPS.filter(function (g) { return g.some(function (h) { return text.indexOf(h) >= 0; }); }).length;
      if (hits >= 3) { header = rows[i]; break; }
    }
    if (!header) continue;
    var hc = cells(header);
    if (hc.some(function (c) { return norm(c.textContent).indexOf("stt") >= 0; })) return;
    var cg = Array.prototype.find.call(table.children, function (c) { return c.tagName === "COLGROUP"; });
    if (!cg) { cg = document.createElement("colgroup"); table.insertBefore(cg, table.firstChild); }
    var col = document.createElement("col"); col.setAttribute("width", "1%"); cg.insertBefore(col, cg.firstChild);
    header.insertBefore(serial(hc[0], "STT"), header.firstChild);
    var n = 1;
    for (var j = rows.indexOf(header) + 1; j < rows.length; j++) {
      var rc = cells(rows[j]);
      if (!rc.length || rc.length !== hc.length || rc.some(function (c) { return c.hasAttribute("colspan"); })) continue;
      rows[j].insertBefore(serial(rc[0], String(n++)), rows[j].firstChild);
    }
    return;
  }
})();`;

/** Bề ngang trang theo px CSS (96/inch) — để bản xem trên màn hình giống tờ giấy. */
export function pageCssWidth(paperSize: string, landscape: boolean): number {
  return Math.round(pageBox(paperSize, landscape).width * PX_PER_MM);
}

/**
 * Bản xem trên màn hình:
 * - báo chiều cao trang về app mỗi khi nội dung đổi (ảnh QR tải muộn vẫn đo đúng),
 * - `__hsFit()`: cuộn lên đầu, thu cả tờ phiếu vừa khung rồi báo "fitted" để app chụp ảnh,
 * - `__hsUnfit()`: trả lại như cũ.
 */
const SCREEN_SCRIPT = `(function () {
  function post(msg) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }
  function sendHeight() { post({ type: "height", height: document.documentElement.scrollHeight }); }
  if (window.ResizeObserver) new ResizeObserver(sendHeight).observe(document.body);
  Array.prototype.forEach.call(document.images, function (img) { img.addEventListener("load", sendHeight); });
  window.addEventListener("load", sendHeight);
  sendHeight();
  window.__hsFit = function () {
    var root = document.documentElement, body = document.body;
    window.scrollTo(0, 0);
    root.style.overflow = "hidden";
    body.style.transform = "";
    var f = window.innerHeight / root.scrollHeight;
    if (f < 1) { body.style.transformOrigin = "top center"; body.style.transform = "scale(" + f + ")"; }
    requestAnimationFrame(function () { requestAnimationFrame(function () { post({ type: "fitted" }); }); });
  };
  window.__hsUnfit = function () {
    document.documentElement.style.overflow = "";
    document.body.style.transform = "";
  };
})();`;

/**
 * Trang HTML đầy đủ (giống web), đúng khổ giấy của mẫu. `screen`: bản xem
 * trên màn hình / chụp ảnh — rộng đúng bằng tờ giấy, có lề như khi in.
 */
export function printDocument(r: PrintPage, opts: { screen?: boolean } & PageOptions = {}): string {
  const box = pageBox(r.paperSize, r.landscape, opts);
  const named = ['A4', 'A5', 'A6'].includes(r.paperSize) && !opts.hostWidth;
  const size = named ? `${r.paperSize} ${r.landscape ? 'landscape' : 'portrait'}` : `${mm(box.width)} ${mm(box.height)}`;
  const viewport = opts.screen ? `width=${pageCssWidth(r.paperSize, r.landscape)}` : 'width=device-width, initial-scale=1';
  const screenCss = opts.screen ? `body { padding: ${marginCss(box)}; background: #fff; }` : '';
  const scripts = opts.screen ? SERIAL_COLUMN_SCRIPT + SCREEN_SCRIPT : SERIAL_COLUMN_SCRIPT;
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><meta name="viewport" content="${viewport}" />
<style>
@page { size: ${size}; margin: ${marginCss(box)}; }
html, body { margin: 0; padding: 0; width: 100%; max-width: 100%; }
body { font-family: Arial, sans-serif; font-size: 13px; color: #000; overflow-wrap: anywhere; }
.print-content { width: 100%; max-width: 100%; }
table { width: 100% !important; max-width: 100% !important; border-collapse: collapse; }
td, th { padding: 4px 8px; }
h1, h2, h3 { margin: 8px 0; }
img, svg, canvas { max-width: 100% !important; height: auto; }
* { box-sizing: border-box; }
${screenCss}
</style></head><body><div class="print-content">${r.content}</div><script>${scripts}</script></body></html>`;
}

/** Đổi tên file tạm theo mã phiếu (vd DH000123.png) để người nhận dễ nhận ra. */
export async function renameTemp(uri: string, code: string, ext: 'pdf' | 'png'): Promise<string> {
  const safeName = `${code.replace(/[^A-Za-z0-9._-]/g, '_') || 'phieu'}.${ext}`;
  try {
    const target = new File(Paths.cache, safeName);
    if (target.exists) target.delete();
    await new File(uri).move(target);
    return target.uri;
  } catch {
    return uri;
  }
}

/**
 * Dựng file PDF đúng khổ giấy của mẫu, đặt tên theo mã phiếu (vd HD000123.pdf)
 * để gửi đi cho dễ nhận. `hostWidth`: in ra máy in nhiệt (mẫu hẹp hơn thì đặt
 * giữa cuộn giấy); `rollHeight`: chiều dài phiếu giấy cuộn.
 */
export async function makePrintPdf(r: PrintPage, code: string, opts: PageOptions = {}): Promise<string> {
  const box = pageBox(r.paperSize, r.landscape, opts);
  const x = Math.round(box.marginX * PT_PER_MM);
  const y = Math.round(box.marginY * PT_PER_MM);
  const { uri } = await Print.printToFileAsync({
    html: printDocument(r, opts),
    ...pageSizePt(r.paperSize, r.landscape, opts),
    margins: { left: x, right: x, top: y, bottom: y },
  });
  return renameTemp(uri, code, 'pdf');
}

// ---------- Máy in đã chọn ----------

export interface SavedPrinter {
  name: string;
  url: string;
}

const PRINTER_KEY = 'hs_printer';

export async function loadPrinter(): Promise<SavedPrinter | null> {
  if (Platform.OS !== 'ios') return null;
  try {
    const raw = await AsyncStorage.getItem(PRINTER_KEY);
    const p = raw ? (JSON.parse(raw) as SavedPrinter) : null;
    return p?.url ? p : null;
  } catch {
    return null;
  }
}

/** Mở danh sách máy in (AirPrint) để chọn 1 lần; app nhớ cho lần sau. */
export async function choosePrinter(): Promise<SavedPrinter | null> {
  if (Platform.OS !== 'ios') return null;
  try {
    const p = await Print.selectPrinterAsync();
    if (!p?.url) return null;
    const saved = { name: p.name || 'Máy in', url: p.url };
    await AsyncStorage.setItem(PRINTER_KEY, JSON.stringify(saved)).catch(() => {});
    return saved;
  } catch {
    // Người dùng đóng danh sách máy in.
    return null;
  }
}

/** iOS dùng AirPrint đã chọn; Android mở hộp thoại in của hệ thống. */
export async function printToPrinter(pdfUri: string, printer: SavedPrinter | null = null): Promise<void> {
  await Print.printAsync(
    Platform.OS === 'ios' && printer ? { uri: pdfUri, printerUrl: printer.url } : { uri: pdfUri },
  );
}

// ---------- Android: máy in nhiệt Bluetooth ----------

export type { PairedDevice };

export interface BtTarget {
  type: 'bt';
  name: string;
  address: string;
  paper: ThermalPaper;
}

/** Cách in đã chọn trên Android: máy in nhiệt Bluetooth, hoặc hộp thoại in của hệ thống (máy in Wi-Fi, lưu PDF). */
export type AndroidPrinter = BtTarget | { type: 'system' };

/** Số điểm 1 hàng của đầu in 203 dpi (8 điểm/mm): 72 mm → 576, 48 mm → 384. */
export const THERMAL_DOTS: Record<ThermalPaper, number> = { K80: THERMAL_WIDTH_MM.K80 * 8, K58: THERMAL_WIDTH_MM.K58 * 8 };

const ANDROID_PRINTER_KEY = 'hs_android_printer';

/** Bản build có module in Bluetooth (bản cũ / Expo Go thì vẫn dùng hộp thoại in của Android). */
export const btPrintSupported = () => Platform.OS === 'android' && !!BtPrinter;

function parseAndroidPrinter(raw: string | null): AndroidPrinter | null {
  if (!raw) return null;
  const p = JSON.parse(raw) as Partial<BtTarget> | { type?: string };
  if (p.type === 'system') return { type: 'system' };
  if (p.type !== 'bt') return null;
  const bt = p as Partial<BtTarget>;
  if (!bt.address || !bt.name || (bt.paper !== 'K80' && bt.paper !== 'K58')) return null;
  return { type: 'bt', name: bt.name, address: bt.address, paper: bt.paper };
}

export async function loadAndroidPrinter(): Promise<AndroidPrinter | null> {
  if (!btPrintSupported()) return null;
  try {
    return parseAndroidPrinter(await AsyncStorage.getItem(ANDROID_PRINTER_KEY));
  } catch {
    return null;
  }
}

export async function saveAndroidPrinter(p: AndroidPrinter): Promise<void> {
  await AsyncStorage.setItem(ANDROID_PRINTER_KEY, JSON.stringify(p)).catch(() => {});
}

/** Quyền "Thiết bị lân cận" (Android 12+) để đọc máy đã ghép đôi và nối máy in. */
export async function ensureBtPermission(): Promise<'granted' | 'denied' | 'blocked'> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return 'granted';
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
  if (r === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
  return r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
}

/** Lỗi của module → câu tiếng Việt; lỗi khác giữ nguyên. */
function btError(e: unknown): unknown {
  const message = btErrorMessage(e);
  return message ? new Error(message) : e;
}

/** Máy đã ghép đôi; máy tự báo là máy in xếp trước. Cần quyền trước (`ensureBtPermission`). */
export async function listPairedDevices(): Promise<PairedDevice[]> {
  if (!BtPrinter) return [];
  try {
    const list = await BtPrinter.pairedDevices();
    return [...list].sort((a, b) => Number(b.printer) - Number(a.printer) || a.name.localeCompare(b.name));
  } catch (e) {
    throw btError(e);
  }
}

/**
 * In file PDF ra máy in nhiệt Bluetooth (dựng bằng `makePrintPdf(…, { hostWidth:
 * THERMAL_WIDTH_MM[paper] })`): trang PDF vẽ vừa bề ngang đầu in.
 */
export async function printBt(target: BtTarget, pdfUri: string): Promise<void> {
  if (!BtPrinter) throw new Error('Bản app này chưa in Bluetooth được, hãy cập nhật app');
  if ((await ensureBtPermission()) !== 'granted') {
    throw new Error('Chưa cho phép app kết nối thiết bị lân cận (Bluetooth)');
  }
  try {
    await BtPrinter.printPdf(target.address, pdfUri, THERMAL_DOTS[target.paper]);
  } catch (e) {
    throw btError(e);
  }
}
