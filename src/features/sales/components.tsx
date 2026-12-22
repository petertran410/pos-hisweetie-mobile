import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { dateVN, money, qty } from '@/core/format';
import { C, Card, Divider, gradients, Icon, Pill, PressableScale, QtyStepper, radius, shadow, toneColors, Txt, type Tone } from '@/ui';
import type { CartLine, SaleProduct } from './cart';
import {
  canChooseLineVat,
  getLineListPrice,
  getLineReducedPrice,
  getLineUnitPrice,
  getSavedLinePrice,
  LINE_PRICE_REDUCTION_PERCENT,
} from './lineVat';
import type { StockCell } from './api';
import type { PriceHistoryRow, ShippingFeeHistoryRow } from './mappers';
import { mediaUri } from '@/core/config';

/** Ảnh sản phẩm (chỉ nhận https ở bản phát hành); không có ảnh thì hiện biểu tượng. */
export function Thumb({ uri, size = 52 }: { uri?: string | null; size?: number }) {
  const src = uri ? mediaUri(uri) : null;
  const ok = !!src && (src.startsWith('https://') || (__DEV__ && src.startsWith('http://')));
  return (
    <View style={[styles.thumb, { width: size, height: size }]}>
      {ok ? (
        <Image source={{ uri: src as string }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <Icon name="package" size={size * 0.42} color={C.faint} />
      )}
    </View>
  );
}

/** "Tồn 42 gói" — đỏ khi hết/âm. */
export function StockText({
  onHand,
  unit,
  label = 'Tồn',
}: {
  onHand?: number | null;
  unit?: string | null;
  /** "Tồn phiếu" khi bán hàng sự kiện. */
  label?: string;
}) {
  if (onHand === null || onHand === undefined) return null;
  const bad = onHand <= 0;
  return (
    <Txt variant="caption" color={bad ? '#B91C1C' : C.muted} numeric>
      {bad ? `${label === 'Tồn' ? 'Hết hàng' : `Hết ${label.toLowerCase()}`} (${qty(onHand)})` : `${label} ${qty(onHand)}${unit ? ` ${unit}` : ''}`}
    </Txt>
  );
}

/** Nút xóa tròn riêng bên trái ô số lượng (luôn hiện, không phụ thuộc số lượng). */
/** Nới vùng bấm của nút chữ nhỏ ("Sửa", "Nhân bản") cho dễ bấm bằng ngón tay. */
const LINK_SLOP = { top: 10, bottom: 10, left: 8, right: 8 };

function RemoveButton({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      accessibilityLabel={`Xóa ${name}`}
      hitSlop={4}
      scaleTo={0.88}
      style={styles.removeBtn}>
      <Icon name="trash" size={19} color={toneColors.danger.fg} strokeWidth={2.1} />
    </PressableScale>
  );
}

/**
 * Một dòng hàng trong danh sách chọn: bấm + để thêm, đã có trong giỏ thì hiện
 * − SL +. Đã có trong giỏ và có `onEdit`: bấm vào hàng để sửa dòng đó (giá,
 * giảm giá, ghi chú, xóa) thay vì cộng thêm 1. Có `onRemove`: nút xóa riêng
 * bên trái ô số lượng (nút − dừng ở 1, giống dòng trong giỏ).
 */
export function ProductRow({
  product,
  price,
  inCart,
  showStock,
  onAdd,
  onChangeQty,
  onEdit,
  onRemove,
  stockLabel,
}: {
  product: SaleProduct;
  price: number;
  inCart: number;
  showStock: boolean;
  /** Nhãn số tồn ("Tồn phiếu" khi bán hàng sự kiện). */
  stockLabel?: string;
  onAdd: () => void;
  onChangeQty: (n: number) => void;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  const edit = inCart > 0 && onEdit ? onEdit : null;
  return (
    <View style={styles.product}>
      <PressableScale
        onPress={edit ?? onAdd}
        accessibilityLabel={edit ? `Sửa ${product.name}` : `Thêm ${product.name}`}
        scaleTo={0.985}
        style={styles.productMain}>
        <Thumb uri={product.image} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="body" weight="semibold" numberOfLines={2}>
            {product.name}
          </Txt>
          <Txt variant="caption" color={C.muted} numberOfLines={1}>
            {product.code}
            {product.unit ? ` · ${product.unit}` : ''}
          </Txt>
          {showStock ? <StockText onHand={product.onHand} unit={product.unit} label={stockLabel} /> : null}
          {edit ? (
            <Txt variant="caption" weight="semibold" color={C.brand}>
              Sửa
            </Txt>
          ) : null}
        </View>
      </PressableScale>
      <View style={{ alignItems: 'flex-end', gap: 8 }}>
        <Txt variant="body" weight="bold" numeric>
          {money(price)}
        </Txt>
        {inCart > 0 ? (
          <View style={styles.lineQty}>
            {onRemove ? <RemoveButton name={product.name} onPress={onRemove} /> : null}
            <QtyStepper value={inCart} onChange={onChangeQty} min={onRemove ? 1 : 0} size="small" label={product.name} />
          </View>
        ) : (
          <PressableScale onPress={onAdd} haptic="selection" accessibilityLabel={`Thêm ${product.name}`} hitSlop={4} scaleTo={0.88} style={styles.addBtn}>
            <Icon name="plus" size={20} color={C.white} strokeWidth={2.4} />
          </PressableScale>
        )}
      </View>
    </View>
  );
}

/** Thanh giỏ hàng nổi ở cuối màn chọn hàng. */
export function CartBar({
  count,
  total,
  onPress,
  action = 'Thanh toán',
}: {
  count: number;
  total: number;
  onPress: () => void;
  /** Chữ bên phải thanh (mặc định "Thanh toán"). */
  action?: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      haptic="light"
      scaleTo={0.97}
      accessibilityLabel={`Giỏ hàng ${qty(count)} món, ${money(total)} đồng. ${action}`}
      style={styles.cartBarWrap}>
      <LinearGradient colors={[...gradients.brand]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cartBar}>
        <View style={styles.cartIcon}>
          <Icon name="shopping-cart" size={20} color={C.white} />
          <View style={styles.badge}>
            <Txt variant="caption" weight="bold" color={C.brandDark} numeric>
              {qty(count)}
            </Txt>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="caption" color="rgba(255,255,255,0.85)">
            Tạm tính
          </Txt>
          <Txt variant="heading" weight="bold" color={C.white} numeric>
            {money(total)} ₫
          </Txt>
        </View>
        <Txt variant="body" weight="semibold" color={C.white}>
          {action}
        </Txt>
        <Icon name="chevron-right" size={20} color={C.white} />
      </LinearGradient>
    </PressableScale>
  );
}

/** Nhãn của dòng lấy từ đơn: quà tặng, mua ưu đãi, bục rách, cận date. */
type LineTag = { label: string; tone: Tone };

function lineTags(line: CartLine): LineTag[] {
  const o = line.origin;
  const vat: LineTag | null = canChooseLineVat(line)
    ? line.lineVatRate == null
      ? { label: 'Chưa chọn GTGT', tone: 'warning' }
      : { label: `GTGT ${line.lineVatRate}%`, tone: 'info' }
    : null;
  const tags: (LineTag | null)[] = [
    o?.lineType === 'gift' ? { label: 'Quà tặng', tone: 'success' } : null,
    o?.lineType === 'discounted_buy' ? { label: 'Mua ưu đãi', tone: 'success' } : null,
    o?.conditionType === 'damaged' ? { label: 'Bục rách', tone: 'warning' } : null,
    o?.conditionType === 'near_expiry' ? { label: 'Cận date', tone: 'warning' } : null,
    vat,
  ];
  return tags.filter((t): t is LineTag => !!t);
}

/** "Giá cũ ~~120,000~~ → trước VAT 8%: 111,111.11" cho dòng chứng từ cũ; không phải dòng cũ thì không hiện. */
export function LegacyPriceNote({ line }: { line: CartLine }) {
  const list = getLineListPrice(line);
  const reduced = getLineReducedPrice(line);
  if (list == null || reduced == null) return null;
  return (
    <Txt variant="caption" color={C.muted} numeric>
      Giá cũ{' '}
      <Txt variant="caption" color={C.faint} style={styles.strike}>
        {money(list)}
      </Txt>{' '}
      → trước VAT {LINE_PRICE_REDUCTION_PERCENT}%: {money(reduced)}
    </Txt>
  );
}

/**
 * Một dòng trong giỏ: tên, đơn giá × SL, thành tiền; bấm để sửa. `locked`:
 * chỉ xem. Có `onRemove`: nút xóa riêng bên trái ô số lượng.
 */
export function LineRow({
  line,
  total,
  onPress,
  onChangeQty,
  onRemove,
  onDuplicate,
  locked,
  eventStock,
}: {
  line: CartLine;
  total: number;
  onPress: () => void;
  onChangeQty: (n: number) => void;
  onRemove?: () => void;
  /** Thêm 1 dòng cùng sản phẩm ngay dưới (giống nút nhân bản dòng của web). */
  onDuplicate?: () => void;
  locked?: boolean;
  /** Bán hàng sự kiện: tồn phiếu còn lại và tổng SL đang bán của sản phẩm này. */
  eventStock?: { remaining: number; selling: number } | null;
}) {
  // Giá đã gồm GTGT dòng (đơn giá × SL = thành tiền).
  const saved = getSavedLinePrice(line);
  const net = getLineUnitPrice(line);
  const tags = lineTags(line);
  return (
    <View style={styles.line}>
      <View style={{ flex: 1, gap: 3 }}>
        <PressableScale
          onPress={locked ? undefined : onPress}
          disabled={locked}
          accessibilityLabel={locked ? line.product.name : `Sửa ${line.product.name}`}
          scaleTo={0.985}
          style={{ gap: 3 }}>
          <Txt variant="body" weight="semibold" numberOfLines={2}>
            {line.product.name}
          </Txt>
          {tags.length ? (
            <View style={styles.tags}>
              {tags.map((t) => (
                <Pill key={t.label} label={t.label} tone={t.tone} />
              ))}
            </View>
          ) : null}
          <Txt variant="caption" color={C.muted} numeric>
            {saved.discount > 0 ? (
              <>
                <Txt variant="caption" color={C.faint} style={styles.strike}>
                  {money(saved.price)}
                </Txt>{' '}
                {money(net)}
              </>
            ) : (
              money(saved.price)
            )}
            {line.product.unit ? ` / ${line.product.unit}` : ''}
          </Txt>
          <LegacyPriceNote line={line} />
          {eventStock ? (
            <Txt
              variant="caption"
              weight={eventStock.selling > eventStock.remaining ? 'semibold' : undefined}
              color={eventStock.selling > eventStock.remaining ? '#B91C1C' : C.muted}
              numeric>
              Tồn phiếu {qty(Math.max(0, eventStock.remaining))} · đang bán {qty(eventStock.selling)}
              {eventStock.selling > eventStock.remaining ? ' — vượt tồn phiếu' : ''}
            </Txt>
          ) : null}
          {line.note ? (
            <Txt variant="caption" color={C.muted} numberOfLines={1}>
              Ghi chú: {line.note}
            </Txt>
          ) : null}
        </PressableScale>
        {locked ? null : (
          <View style={styles.lineActions}>
            <PressableScale onPress={onPress} accessibilityLabel={`Sửa ${line.product.name}`} hitSlop={LINK_SLOP} scaleTo={0.94}>
              <Txt variant="caption" weight="semibold" color={C.brand}>
                Sửa
              </Txt>
            </PressableScale>
            {onDuplicate ? (
              <PressableScale
                onPress={onDuplicate}
                haptic="selection"
                accessibilityLabel={`Nhân bản dòng ${line.product.name}`}
                hitSlop={LINK_SLOP}
                scaleTo={0.94}
                style={styles.lineAction}>
                <Icon name="copy" size={13} color={C.brand} strokeWidth={2.2} />
                <Txt variant="caption" weight="semibold" color={C.brand}>
                  Nhân bản
                </Txt>
              </PressableScale>
            ) : null}
          </View>
        )}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 8 }}>
        <Txt variant="body" weight="bold" numeric>
          {money(total)}
        </Txt>
        {locked ? (
          <Txt variant="label" color={C.muted} numeric>
            SL {qty(line.quantity)}
          </Txt>
        ) : (
          <View style={styles.lineQty}>
            {onRemove ? <RemoveButton name={line.product.name} onPress={onRemove} /> : null}
            <QtyStepper value={line.quantity} onChange={onChangeQty} min={1} size="small" label={line.product.name} />
          </View>
        )}
      </View>
    </View>
  );
}

/** Dòng tổng kết: nhãn trái, số phải. */
export function SumRow({
  label,
  value,
  strong,
  tone,
  onPress,
  hint,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
  tone?: 'danger' | 'success';
  onPress?: () => void;
  hint?: string;
}) {
  const color = tone === 'danger' ? '#B91C1C' : tone === 'success' ? '#15803D' : C.text;
  const body = (
    <View style={styles.sum}>
      <View style={{ flex: 1 }}>
        <Txt variant={strong ? 'body' : 'label'} weight={strong ? 'semibold' : 'regular'} color={strong ? C.text : C.muted}>
          {label}
        </Txt>
        {hint ? (
          <Txt variant="caption" color={C.faint}>
            {hint}
          </Txt>
        ) : null}
      </View>
      {typeof value === 'string' ? (
        <Txt variant={strong ? 'heading' : 'body'} weight={strong ? 'bold' : 'medium'} color={color} numeric>
          {value}
        </Txt>
      ) : (
        value
      )}
      {onPress ? <Icon name="chevron-right" size={16} color={C.faint} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <PressableScale onPress={onPress} accessibilityLabel={label} scaleTo={0.98}>
      {body}
    </PressableScale>
  );
}

/** Tồn, khách đặt, đặt NCC, đang đi đường, tồn KM tại chi nhánh đang chọn (màn Sửa hàng). */
export function StockCard({ cells, unit }: { cells: StockCell[]; unit?: string | null }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="label" weight="semibold">
        Tồn kho tại chi nhánh{unit ? ` (${unit})` : ''}
      </Txt>
      <Card style={styles.stockGrid}>
        {cells.map((c) => (
          <View
            key={c.key}
            accessible
            accessibilityLabel={`${c.label}: ${c.value === undefined ? 'đang tải' : c.value === null ? 'không có số liệu' : qty(c.value)}`}
            style={styles.stockCell}>
            <Txt variant="caption" color={C.muted} numberOfLines={1}>
              {c.label}
            </Txt>
            <Txt
              variant="body"
              weight="bold"
              numeric
              color={c.key === 'onHand' && typeof c.value === 'number' && c.value <= 0 ? toneColors.danger.fg : c.value == null ? C.faint : C.text}>
              {c.value === undefined ? '…' : c.value === null ? '—' : qty(c.value)}
            </Txt>
          </View>
        ))}
      </Card>
    </View>
  );
}

interface HistoryState<R> {
  rows: R[];
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
}

export type PriceHistoryState = HistoryState<PriceHistoryRow>;
export type ShippingFeeHistoryState = HistoryState<ShippingFeeHistoryRow>;

/** Khung chung của thẻ lịch sử: tiêu đề, đang tải, lỗi (bấm để thử lại), trống, rồi từng hóa đơn. */
function HistoryCard<R extends { code: string }>({
  title,
  subject,
  empty,
  rows,
  loading,
  error,
  onRetry,
  renderRow,
}: HistoryState<R> & {
  title: string;
  /** "lịch sử giá" → "Đang tải lịch sử giá…", "Không tải được lịch sử giá…". */
  subject: string;
  empty: string;
  renderRow: (r: R) => ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="label" weight="semibold">
        {title}
      </Txt>
      <Card style={{ paddingVertical: 2 }}>
        {loading ? (
          <View style={styles.historyMsg}>
            <ActivityIndicator size="small" color={C.brand} />
            <Txt variant="caption" color={C.muted}>
              Đang tải {subject}…
            </Txt>
          </View>
        ) : error ? (
          <PressableScale onPress={onRetry} accessibilityRole="button" scaleTo={0.98} style={styles.historyMsg}>
            <Icon name="refresh-cw" size={16} color={C.brand} />
            <Txt variant="caption" color={C.brand} weight="semibold">
              Không tải được {subject}. Bấm để thử lại
            </Txt>
          </PressableScale>
        ) : !rows.length ? (
          <View style={styles.historyMsg}>
            <Txt variant="caption" color={C.muted}>
              {empty}
            </Txt>
          </View>
        ) : (
          rows.map((r, i) => (
            <View key={`${r.code}-${i}`}>
              {i ? <Divider inset={14} /> : null}
              {renderRow(r)}
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

/** Giá khách đã mua món này ở 5 hóa đơn gần nhất (màn Sửa hàng, sheet dòng hàng của chi tiết chứng từ). */
export function PriceHistoryCard({
  currentCode,
  empty = 'Khách chưa mua món này tại chi nhánh đang chọn',
  ...state
}: PriceHistoryState & {
  /** Hóa đơn đang xem: dòng trùng mã được gắn nhãn "Hóa đơn này". */
  currentCode?: string;
  empty?: string;
}) {
  return (
    <HistoryCard
      {...state}
      title="Lịch sử giá 5 hóa đơn gần nhất"
      subject="lịch sử giá"
      empty={empty}
      renderRow={(r) => (
        <View
          accessible
          accessibilityLabel={`${r.code}${r.code === currentCode ? ' (hóa đơn này)' : ''}, ${dateVN(r.date)}, giá ${money(r.finalPrice)} đồng${r.discount > 0 ? `, đã giảm ${money(r.discount)}` : ''}, số lượng ${qty(r.quantity)}`}
          style={styles.historyRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Txt variant="body" weight="semibold" numeric numberOfLines={1} style={{ flexShrink: 1 }}>
                {r.code}
              </Txt>
              {currentCode && r.code === currentCode ? <Pill label="Hóa đơn này" tone="brand" /> : null}
            </View>
            <Txt variant="caption" color={C.muted} numeric numberOfLines={1}>
              {[dateVN(r.date), `SL ${qty(r.quantity)}`].filter(Boolean).join(' · ')}
            </Txt>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Txt variant="body" weight="bold" numeric>
              {money(r.finalPrice)}
            </Txt>
            {r.discount > 0 ? (
              <Txt variant="caption" color={C.muted} numeric>
                (-{money(r.discount)})
              </Txt>
            ) : null}
          </View>
        </View>
      )}
    />
  );
}

/** Phí ship ở 5 hóa đơn gần nhất có phí ship của khách, mọi chi nhánh (màn Giảm giá và phí ship). */
export function ShippingFeeHistoryCard(state: ShippingFeeHistoryState) {
  return (
    <HistoryCard
      {...state}
      title="Phí ship 5 lần gần nhất"
      subject="lịch sử phí ship"
      empty="Khách chưa có hóa đơn nào tính phí ship"
      renderRow={(r) => (
        <View accessible accessibilityLabel={`${r.code}, ${dateVN(r.date)}, phí ship ${money(r.amount)} đồng`} style={styles.historyRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="body" weight="semibold" numeric numberOfLines={1}>
              {r.code}
            </Txt>
            <Txt variant="caption" color={C.muted} numeric numberOfLines={1}>
              {dateVN(r.date)}
            </Txt>
          </View>
          <Txt variant="body" weight="bold" numeric>
            {money(r.amount)}
          </Txt>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  stockGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14, paddingVertical: 8 },
  stockCell: { width: '33.33%', paddingVertical: 6, paddingRight: 8, gap: 2 },
  historyMsg: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 14 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  thumb: {
    borderRadius: 12,
    backgroundColor: '#F1F5F8',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  productMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  product: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.card,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBarWrap: { borderRadius: 18, ...shadow, shadowOpacity: 0.18, shadowRadius: 14 },
  cartBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
  },
  cartIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  // Nút xóa cách nút − 12pt để khó bấm nhầm.
  lineQty: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  // "Sửa" và "Nhân bản" cách nhau đủ rộng để không bấm nhầm (vùng bấm nới thêm bằng LINK_SLOP).
  lineActions: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 2 },
  lineAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  removeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: toneColors.danger.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strike: { textDecorationLine: 'line-through' },
  sum: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, minHeight: 40 },
});
