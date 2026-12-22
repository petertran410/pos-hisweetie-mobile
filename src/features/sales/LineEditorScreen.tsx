import { router, useLocalSearchParams } from 'expo-router';
import { canDo } from '@/core/can';
import { useSession } from '@/core/session';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { money, parseQty, percentInput, qty } from '@/core/format';
import { Button, C, Card, ChipGroup, EmptyState, Icon, MoneyField, QtyField, SheetHeader, TextField, toast, toneColors, Txt } from '@/ui';
import { useProductDetail } from '../products/api';
import { useLineStock, useProductPriceHistory, type StockCell } from './api';
import type { CartLine } from './cart';
import { LegacyPriceNote, PriceHistoryCard, StockCard, Thumb, type PriceHistoryState } from './components';
import {
  canChooseLineVat,
  getLineTotal,
  getLineUnitPrice,
  getLineVatRate,
  getSavedLinePrice,
  LINE_VAT_OPTIONS,
  toNetUnitPrice,
} from './lineVat';
import { useSalePerms, type SalePerms } from './perms';
import { useSaleScope, useScopedCart } from './scope';
import { discountAmount } from './totals';

type DiscountKind = 'amount' | 'percent';

/** Sửa 1 dòng: số lượng, giá bán, giảm giá, ghi chú; hoặc xóa khỏi giỏ. */
export function LineEditorView({
  line,
  perms,
  history,
  stock,
  onOpenProduct,
  image,
  onSave,
  onDuplicate,
  onRemove,
}: {
  line: CartLine;
  perms: SalePerms;
  /** Giá khách đã mua món này (không có = chưa chọn khách / không có quyền: ẩn). */
  history?: PriceHistoryState;
  /** Số tồn tại chi nhánh (không có = không có quyền xem tồn: ẩn). */
  stock?: StockCell[];
  /** Bấm khung sản phẩm: xem chi tiết hàng hóa (không có = không có quyền xem hàng hóa). */
  onOpenProduct?: () => void;
  /** Ảnh thay khi dòng hàng chưa có ảnh (dòng lấy từ đơn / hóa đơn không kèm ảnh). */
  image?: string | null;
  onSave: (patch: Pick<CartLine, 'quantity' | 'price' | 'discount' | 'note' | 'lineVatRate'>) => void;
  /** Lưu dòng đang sửa rồi thêm 1 dòng cùng sản phẩm ngay dưới (giống nút nhân bản dòng của web). */
  onDuplicate?: (patch: Pick<CartLine, 'quantity' | 'price' | 'discount' | 'note' | 'lineVatRate'>) => void;
  onRemove: () => void;
}) {
  const [quantity, setQuantity] = useState(line.quantity);
  const [price, setPrice] = useState(line.price);
  const [discount, setDiscount] = useState(line.discount);
  const [kind, setKind] = useState<DiscountKind>('amount');
  // Chữ đang gõ ở ô %, giữ nguyên chữ để gõ được số lẻ ("12." → "12.5").
  const [percentText, setPercentText] = useState('');
  const [note, setNote] = useState(line.note);
  // GTGT dòng (chỉ SP7601): undefined = chưa chọn.
  const [lineVatRate, setLineVatRate] = useState(line.lineVatRate);

  // Dòng đang sửa trên màn: giá bán và thành tiền đã gồm GTGT (đơn giá × SL = thành tiền).
  const draft = { ...line, quantity, price, discount, lineVatRate };
  const vatChoice = canChooseLineVat(line);
  const vatOn = getLineVatRate(draft) > 0;
  const net = Math.max(0, getLineUnitPrice(draft));
  const total = getLineTotal(draft);
  const savedDiscount = getSavedLinePrice(draft).discount;
  const unit = line.product.unit ? ` / ${line.product.unit}` : '';
  const patch = () => ({ quantity, price, discount, note: note.trim(), lineVatRate });

  // Sửa giá bán (giống web): giá gõ đã gồm GTGT → đổi về giá chưa GTGT; thấp hơn
  // đơn giá thì ghi thành giảm giá, cao hơn thì đổi đơn giá.
  const editNet = (n: number) => {
    if (n <= 0) return;
    const typed = toNetUnitPrice(draft, n);
    if (typed < price) setDiscount(Math.round((price - typed) * 100) / 100);
    else {
      setPrice(typed);
      setDiscount(0);
    }
    setPercentText('');
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SheetHeader
        title="Sửa hàng"
        actionLabel="Xong"
        actionDisabled={!(quantity > 0)}
        onAction={() => onSave(patch())}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets>
        <Card
          onPress={onOpenProduct}
          accessibilityLabel={onOpenProduct ? `${line.product.name}. Bấm để xem chi tiết hàng hóa` : undefined}
          style={styles.head}>
          <Thumb uri={line.product.image || image} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="body" weight="semibold" numberOfLines={2}>
              {line.product.name}
            </Txt>
            <Txt variant="caption" color={C.muted}>
              {line.product.code}
              {line.product.conversionValue ? ` · 1 thùng = ${qty(line.product.conversionValue)} ${line.product.unit ?? ''}` : ''}
            </Txt>
          </View>
          {onOpenProduct ? <Icon name="chevron-right" size={18} color={C.faint} /> : null}
        </Card>

        {stock ? <StockCard cells={stock} unit={line.product.unit} /> : null}

        <QtyField label={`Số lượng${line.product.unit ? ` (${line.product.unit})` : ''}`} value={quantity} onChange={setQuantity} />

        {vatChoice ? (
          <View style={{ gap: 8 }}>
            <Txt variant="label" weight="semibold">
              GTGT
            </Txt>
            <ChipGroup
              fill
              options={LINE_VAT_OPTIONS}
              value={lineVatRate == null ? null : lineVatRate === 5 ? '5' : '0'}
              onChange={(v) => setLineVatRate(Number(v))}
            />
            {lineVatRate == null ? (
              <Txt variant="caption" color={toneColors.warning.fg}>
                Chọn 0% hoặc 5% trước khi lưu đơn.
              </Txt>
            ) : null}
          </View>
        ) : null}

        <MoneyField
          label={`Giá bán${unit}`}
          value={net}
          onChange={editNet}
          editable={perms.editPrice}
        />
        <LegacyPriceNote line={draft} />
        {!perms.editPrice ? (
          <Txt variant="caption" color={C.muted}>
            Bạn chưa có quyền sửa giá bán.
          </Txt>
        ) : null}

        {history ? <PriceHistoryCard {...history} /> : null}

        {perms.editDiscount ? (
          <View style={{ gap: 8 }}>
            <Txt variant="label" weight="semibold">
              Giảm giá trên mỗi {line.product.unit ?? 'đơn vị'}
            </Txt>
            <ChipGroup
              fill
              options={[
                { value: 'amount', label: 'Theo số tiền' },
                { value: 'percent', label: 'Theo %' },
              ]}
              value={kind}
              onChange={(k) => {
                setKind(k);
                setPercentText('');
                setDiscount(0);
              }}
            />
            {kind === 'amount' ? (
              <MoneyField
                label={vatOn ? 'Số tiền giảm (chưa gồm GTGT)' : 'Số tiền giảm'}
                value={discount}
                onChange={(n) => setDiscount(discountAmount(price, { type: 'amount', value: n }))}
              />
            ) : (
              <TextField
                label="Phần trăm giảm"
                value={percentText}
                onChangeText={(t) => {
                  const text = percentInput(t);
                  setPercentText(text);
                  const pct = parseQty(text);
                  setDiscount(Math.floor((price * pct) / 100));
                }}
                keyboardType="decimal-pad"
                placeholder="0"
                right={
                  <Txt variant="body" color={C.muted}>
                    %
                  </Txt>
                }
              />
            )}
          </View>
        ) : null}

        <TextField label="Ghi chú" value={note} onChangeText={setNote} placeholder="Không bắt buộc" maxLength={500} />

        <Card style={styles.total}>
          <Txt variant="label" color={C.muted}>
            Thành tiền
          </Txt>
          <Txt variant="title" numeric>
            {money(total)} ₫
          </Txt>
          {savedDiscount > 0 ? (
            <Txt variant="caption" color="#15803D">
              Đã giảm {money(savedDiscount * quantity)} ₫
            </Txt>
          ) : null}
        </Card>

        {onDuplicate ? (
          <Button
            title="Nhân bản dòng"
            variant="outline"
            icon="copy"
            disabled={!(quantity > 0)}
            onPress={() => onDuplicate(patch())}
          />
        ) : null}
        <Button title="Xóa khỏi giỏ" variant="danger" icon="trash" onPress={onRemove} />
      </ScrollView>
    </View>
  );
}

export default function LineEditorScreen() {
  const { rowId } = useLocalSearchParams<{ rowId: string }>();
  const perms = useSalePerms();
  const { store, paths } = useSaleScope();
  const line = useScopedCart((s) => s.lines.find((l) => l.rowId === rowId));
  // Dòng chưa có ảnh (vd mở từ xử lý đơn / hóa đơn): lấy ảnh từ chi tiết hàng hóa
  // (dùng chung bộ nhớ đệm với sheet chi tiết hàng hóa mở từ khung này).
  const productDetail = useProductDetail(line?.product.id ?? 0, perms.products && !!line && !line.product.image);
  const fallbackImage = productDetail.data?.images?.find((i) => !!i.image)?.image ?? null;
  const customerId = useScopedCart((s) => s.customer?.id);
  const user = useSession((s) => s.user);
  // Giống web: chỉ người được sửa giá mới xem lịch sử giá (API cần quyền xem đơn hàng).
  const showHistory = perms.editPrice && canDo(user, 'orders:view') && !!customerId;
  const history = useProductPriceHistory(customerId, line?.product.id ?? 0, showHistory);
  // Dòng tồn như web POS: chỉ cần quyền xem tồn khi bán (`pos_inventory:view`),
  // không cần quyền Kho / Đặt hàng / Đặt hàng nhập. Riêng "Đang đi đường" API vẫn đòi quyền.
  const stock = useLineStock(
    line?.product.id ?? 0,
    line?.product.onHand,
    canDo(user, 'products:view') || canDo(user, 'transfers:view'),
    perms.viewStock,
  );

  if (!line) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <SheetHeader title="Sửa hàng" />
        <EmptyState icon="package" color="slate" title="Không còn dòng hàng này" message="Dòng hàng đã bị xóa khỏi giỏ." />
      </View>
    );
  }

  return (
    <LineEditorView
      // Đổi sang dòng khác (sau khi nhân bản): dựng lại để ô nhập lấy số của dòng mới.
      key={line.rowId}
      line={line}
      perms={perms}
      stock={perms.viewStock ? stock : undefined}
      image={fallbackImage}
      onOpenProduct={
        perms.products
          ? () => router.push({ pathname: paths.product, params: { id: String(line.product.id), chiXem: '1' } } as never)
          : undefined
      }
      history={
        showHistory
          ? {
              rows: history.data ?? [],
              loading: history.isLoading,
              error: history.isError ? history.error : undefined,
              onRetry: () => void history.refetch(),
            }
          : undefined
      }
      onSave={(patch) => {
        store.getState().updateLine(line.rowId, patch);
        router.back();
      }}
      onDuplicate={(patch) => {
        // Giữ thay đổi của dòng đang sửa, thêm dòng mới ngay dưới rồi mở luôn dòng mới để sửa.
        const cart = store.getState();
        cart.updateLine(line.rowId, patch);
        const newRowId = cart.duplicate(line.rowId);
        if (!newRowId) return;
        router.setParams({ rowId: newRowId });
        toast.success('Đã thêm dòng mới, đang sửa dòng mới');
      }}
      onRemove={() =>
        Alert.alert('Xóa khỏi giỏ?', line.product.name, [
          { text: 'Hủy', style: 'cancel' },
          {
            text: 'Xóa',
            style: 'destructive',
            onPress: () => {
              router.back();
              store.getState().remove(line.rowId);
            },
          },
        ])
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  total: { padding: 16, gap: 2 },
});
