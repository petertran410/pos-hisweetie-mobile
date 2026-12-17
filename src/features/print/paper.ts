/**
 * Khổ giấy của mẫu in (cột `paperSize`), cùng quy ước với web
 * (pos-hisweetie/lib/utils/paper.ts). Bản in dàn theo khổ này, máy in nhận
 * đúng khổ này (không dàn lại theo máy in).
 *
 * - `A4` / `A5` / `A6`: giấy tờ.
 * - `K<n>`: giấy cuộn rộng n mm (K58, K80, K76…), dài theo nội dung phiếu.
 * - `<rộng>x<cao>`: khổ tự nhập (mm), vd `100x150`.
 *
 * Trống hoặc khổ lạ → A5 (như trước).
 */

export interface Paper {
  /** Mã khổ đã chuẩn hóa: A5, K80, 100x150. */
  code: string;
  /** Giấy cuộn: không có chiều cao, phiếu dài bao nhiêu in bấy nhiêu. */
  roll: boolean;
  /** Bề ngang giấy (mm). */
  width: number;
  /** Chiều cao giấy (mm); giấy cuộn = null. */
  height: number | null;
  /** Lề (mm). */
  margin: number;
}

const SHEETS: Record<string, { w: number; h: number; margin: number }> = {
  A4: { w: 210, h: 297, margin: 8 },
  A5: { w: 148, h: 210, margin: 8 },
  A6: { w: 105, h: 148, margin: 5 },
};

const inRange = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;

/** Bề ngang đầu in nhiệt in tới được: cuộn 58 mm in 48 mm, cuộn 80 mm in 72 mm. */
export function rollPrintableWidth(width: number): number {
  return width >= 80 ? width - 8 : width - 10;
}

/** Lề trong của giấy cuộn (mm), tính trong vùng in. */
const ROLL_MARGIN = 1.5;
/** Chưa đo được chiều dài phiếu thì dựng trang dài; máy in nhiệt Bluetooth tự cắt phần trắng. */
const ROLL_PAGE_MM = 600;

const A5: Paper = { code: 'A5', roll: false, width: 148, height: 210, margin: 8 };

/** Đọc khổ giấy của mẫu; trống hoặc không hợp lệ → A5. */
export function parsePaper(raw?: string | null): Paper {
  const v = String(raw ?? '').trim().toUpperCase();
  const preset = SHEETS[v];
  if (preset) return { code: v, roll: false, width: preset.w, height: preset.h, margin: preset.margin };
  const k = /^K(\d{2,3})$/.exec(v);
  if (k && inRange(Number(k[1]), 30, 120)) {
    return { code: v, roll: true, width: Number(k[1]), height: null, margin: ROLL_MARGIN };
  }
  const c = /^(\d{2,4})X(\d{2,4})$/.exec(v);
  if (c) {
    const [w, h] = [Number(c[1]), Number(c[2])];
    if (inRange(w, 20, 1000) && inRange(h, 20, 1000)) {
      // Nhãn nhỏ lề hẹp, khổ to lề 8 mm như A4/A5 (giống web)
      const margin = Math.min(8, Math.max(2, Math.round(Math.min(w, h) / 15)));
      return { code: `${w}x${h}`, roll: false, width: w, height: h, margin };
    }
  }
  return A5;
}

/** Tên khổ cho người dùng: "A5 · 148 × 210 mm", "Giấy cuộn 80 mm", "100 × 150 mm". */
export function paperLabel(raw?: string | null): string {
  const p = parsePaper(raw);
  if (p.roll) return `Giấy cuộn ${p.width} mm`;
  const size = `${p.width} × ${p.height} mm`;
  return SHEETS[p.code] ? `${p.code} · ${size}` : size;
}

/** Trang để dựng bản in (mm). */
export interface PageBox {
  width: number;
  height: number;
  marginX: number;
  marginY: number;
}

/**
 * Trang in theo khổ của mẫu.
 * - Giấy cuộn: rộng bằng vùng in (80 mm → 72 mm), dài `rollHeight` (đo từ bản xem).
 * - `hostWidth`: bề ngang vùng in của máy in nhiệt đang in (mm). Mẫu hẹp hơn thì
 *   giữ nguyên cỡ, đặt giữa giấy; mẫu rộng hơn thì máy in thu nhỏ cả tờ cho vừa.
 */
export function pageBox(
  paperSize: string,
  landscape: boolean,
  opts: { hostWidth?: number; rollHeight?: number } = {},
): PageBox {
  const p = parsePaper(paperSize);
  let box: PageBox;
  if (p.roll) {
    const height = opts.rollHeight && opts.rollHeight > 0 ? Math.ceil(opts.rollHeight) : ROLL_PAGE_MM;
    box = { width: rollPrintableWidth(p.width), height, marginX: p.margin, marginY: p.margin };
  } else {
    const [w, h] = landscape ? [p.height!, p.width] : [p.width, p.height!];
    box = { width: w, height: h, marginX: p.margin, marginY: p.margin };
  }
  if (opts.hostWidth && box.width < opts.hostWidth) {
    box = { ...box, width: opts.hostWidth, marginX: box.marginX + (opts.hostWidth - box.width) / 2 };
  }
  return box;
}

/** Mẫu rộng hơn vùng in của máy in nhiệt: in ra sẽ bị thu nhỏ. */
export function shrinksOnPrinter(paperSize: string, landscape: boolean, hostWidth: number): boolean {
  return pageBox(paperSize, landscape).width > hostWidth;
}
