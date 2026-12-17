import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { PermissionsAndroid, Platform } from 'react-native';
import { http } from '@/core/http';
import { btErrorMessage, BtPrinter, type PairedDevice } from '../../../modules/bt-printer';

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

/** Khổ giấy cuộn của máy in nhiệt (mẫu in trên web cũng có 2 khổ này). */
export type ThermalPaper = 'K80' | 'K58';

/** Khổ giấy của mẫu, chữ hoa (mẫu cũ không có thì A5). */
export const templatePaper = (t: PrintTemplate) => (t.paperSize || 'A5').toUpperCase();

/** "Khổ A5" · "Khổ 80 mm" — để chọn mẫu. */
export function paperLabel(paperSize: string): string {
  if (paperSize === 'K80') return 'Khổ 80 mm';
  if (paperSize === 'K58') return 'Khổ 58 mm';
  return `Khổ ${paperSize}`;
}

export async function listTemplates(kind: PrintKind): Promise<PrintTemplate[]> {
  const templates = await http.get<PrintTemplate[]>('/print-templates', { templateFor: kind, isActive: true });
  if (!templates?.length) throw new Error('Chưa có mẫu in cho loại phiếu này');
  return templates;
}

/**
 * Mẫu dùng để in: mẫu người dùng đã chọn (nếu còn bật) → in máy in nhiệt thì mẫu
 * cùng khổ cuộn giấy → mẫu mặc định → mẫu đầu tiên.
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
 * Nội dung in (HTML) của phiếu theo mẫu, kèm khổ giấy. `thermal`: in ra máy in
 * nhiệt khổ đó — nội dung mẫu dàn theo bề ngang cuộn giấy.
 */
export async function renderTemplate(template: PrintTemplate, entityId: number, thermal?: ThermalPaper): Promise<RenderedPrint> {
  const preview = await http.post<{ content?: string }>('/print-templates/preview', {
    templateId: template.id,
    entityId,
  });
  if (!preview?.content) throw new Error('Không tạo được nội dung in');
  // Không in ra máy in nhiệt thì mẫu khổ cuộn vẫn in khổ A5 như trước.
  const size = templatePaper(template);
  return {
    templateId: template.id,
    content: preview.content,
    paperSize: thermal ?? (PAPERS[size]?.thermal ? 'A5' : size),
    landscape: !thermal && template.orientation === 'landscape',
  };
}

/** Lấy danh sách mẫu, chọn mẫu (`pickTemplate`) rồi dựng nội dung in. */
export async function renderPrint(
  kind: PrintKind,
  entityId: number,
  opts: { templateId?: number | null; thermal?: ThermalPaper } = {},
): Promise<RenderedPrint> {
  return renderTemplate(pickTemplate(await listTemplates(kind), opts), entityId, opts.thermal);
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

interface Paper {
  /** mm */
  w: number;
  h: number;
  margin: number;
  thermal?: boolean;
}

const PAPERS: Record<string, Paper> = {
  A4: { w: 210, h: 297, margin: 8 },
  A5: { w: 148, h: 210, margin: 8 },
  A6: { w: 105, h: 148, margin: 8 },
  // Cuộn giấy nhiệt: bề ngang = vùng đầu in in được (80 mm → 72 mm, 58 mm → 48 mm).
  // Trang dài; phần trắng thừa cuối phiếu do module in Bluetooth cắt bỏ.
  K80: { w: 72, h: 600, margin: 1.5, thermal: true },
  K58: { w: 48, h: 600, margin: 1.5, thermal: true },
};
const PT_PER_MM = 72 / 25.4;

/** Khổ giấy lạ → A5. */
const paperOf = (paperSize: string) => PAPERS[paperSize] ?? PAPERS.A5;

/** Bề ngang × cao (mm) theo hướng giấy; giấy cuộn không xoay. */
function pageMm(paperSize: string, landscape: boolean): [number, number] {
  const p = paperOf(paperSize);
  return landscape && !p.thermal ? [p.h, p.w] : [p.w, p.h];
}

/** Kích thước trang (point, 72/inch) theo khổ giấy của mẫu; khổ lạ → A5. */
export function pageSizePt(paperSize: string, landscape: boolean): { width: number; height: number } {
  const [pw, ph] = pageMm(paperSize, landscape);
  return { width: Math.round(pw * PT_PER_MM), height: Math.round(ph * PT_PER_MM) };
}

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
  return Math.round((pageMm(paperSize, landscape)[0] * 96) / 25.4);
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
export function printDocument(r: PrintPage, opts: { screen?: boolean } = {}): string {
  const paper = paperOf(r.paperSize);
  const size = paper.thermal
    ? `${paper.w}mm ${paper.h}mm`
    : `${PAPERS[r.paperSize] ? r.paperSize : 'A5'} ${r.landscape ? 'landscape' : 'portrait'}`;
  const viewport = opts.screen ? `width=${pageCssWidth(r.paperSize, r.landscape)}` : 'width=device-width, initial-scale=1';
  const screenCss = opts.screen ? `body { padding: ${paper.margin}mm; background: #fff; }` : '';
  const scripts = opts.screen ? SERIAL_COLUMN_SCRIPT + SCREEN_SCRIPT : SERIAL_COLUMN_SCRIPT;
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><meta name="viewport" content="${viewport}" />
<style>
@page { size: ${size}; margin: ${paper.margin}mm; }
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

/** Dựng file PDF đúng khổ giấy, đặt tên theo mã phiếu (vd HD000123.pdf) để gửi đi cho dễ nhận. */
export async function makePrintPdf(r: PrintPage, code: string): Promise<string> {
  const margin = Math.round(paperOf(r.paperSize).margin * PT_PER_MM);
  const { uri } = await Print.printToFileAsync({
    html: printDocument(r),
    ...pageSizePt(r.paperSize, r.landscape),
    margins: { left: margin, right: margin, top: margin, bottom: margin },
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

/** Số điểm 1 hàng của đầu in 203 dpi: 72 mm và 48 mm vùng in. */
export const THERMAL_DOTS: Record<ThermalPaper, number> = { K80: 576, K58: 384 };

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

/** In file PDF (đã dựng đúng khổ cuộn giấy) ra máy in nhiệt Bluetooth. */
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
