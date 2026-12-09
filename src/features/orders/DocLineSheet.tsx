import { useRef } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { money, qty } from '@/core/format';
import { C, Card, Divider, Icon, Pill, SheetHeader, Txt } from '@/ui';
import { useProductDetail } from '../products/api';
import { useProductPriceHistory } from '../sales/api';
import { PriceHistoryCard, Thumb, type PriceHistoryState } from '../sales/components';
import type { DocDetail, DocLine } from './api';
import type { DocKind, DocLinePerms } from './model';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Txt variant={strong ? 'body' : 'label'} weight={strong ? 'semibold' : 'regular'} color={strong ? C.text : C.muted} style={{ flex: 1 }}>
        {label}
      </Txt>
      <Txt variant={strong ? 'heading' : 'body'} weight={strong ? 'bold' : 'medium'} numeric>
        {value}
      </Txt>
    </View>
  );
}

/** Sheet 1 dòng hàng của hóa đơn / đơn đặt hàng: thông tin dòng + lịch sử giá 5 hóa đơn gần nhất của khách. */
export function DocLineSheet({
  visible,
  kind,
  line,
  image,
  history,
  currentCode,
  historyEmpty,
  onOpenProduct,
  onClose,
}: {
  visible: boolean;
  kind: DocKind;
  /** Giữ dòng vừa xem khi sheet đang trượt xuống để nội dung không trống. */
  line: DocLine | null;
  image?: string | null;
  /** Không truyền = ẩn lịch sử giá (không có quyền hoặc chứng từ không có khách). */
  history?: PriceHistoryState;
  /** Mã hóa đơn đang xem (gắn nhãn trong lịch sử giá). */
  currentCode?: string;
  historyEmpty?: string;
  /** Không có = không có quyền xem hàng hóa. */
  onOpenProduct?: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  // iOS: đợi sheet đóng hẳn rồi mới mở trang hàng hóa (onDismiss của Modal chỉ có trên iOS).
  const afterDismiss = useRef<(() => void) | null>(null);
  const openProduct = () => {
    if (!onOpenProduct) return;
    if (Platform.OS === 'ios') {
      afterDismiss.current = onOpenProduct;
      onClose();
    } else {
      onClose();
      onOpenProduct();
    }
  };
  const unit = line?.unit ? line.unit.toLowerCase() : 'đơn vị';
  const badges = line
    ? ([
        line.gift ? 'Quà tặng' : null,
        line.condition === 'damaged' ? 'Bục rách' : null,
        line.condition === 'near_expiry' ? 'Cận date' : null,
      ].filter(Boolean) as string[])
    : [];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      onDismiss={() => {
        const run = afterDismiss.current;
        afterDismiss.current = null;
        run?.();
      }}>
      {line ? (
        <View style={{ flex: 1, backgroundColor: C.bg }}>
          <SheetHeader title="Chi tiết dòng hàng" onCancel={onClose} cancelLabel="Đóng" />
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
            <Card
              onPress={onOpenProduct ? openProduct : undefined}
              accessibilityLabel={onOpenProduct ? `${line.name}. Bấm để xem chi tiết hàng hóa` : undefined}
              style={styles.head}>
              <Thumb uri={image} size={56} />
              <View style={{ flex: 1, gap: 4 }}>
                <Txt variant="body" weight="semibold" numberOfLines={2}>
                  {line.name}
                </Txt>
                {line.code ? (
                  <Txt variant="caption" color={C.muted}>
                    {line.code}
                  </Txt>
                ) : null}
                {badges.length ? (
                  <View style={styles.badges}>
                    {badges.map((b) => (
                      <Pill key={b} label={b} tone={b === 'Quà tặng' ? 'success' : 'warning'} />
                    ))}
                  </View>
                ) : null}
              </View>
              {onOpenProduct ? <Icon name="chevron-right" size={18} color={C.faint} /> : null}
            </Card>

            <Card style={styles.info}>
              <Row label="Số lượng" value={`${qty(line.quantity)}${line.unit ? ` ${line.unit}` : ''}`} />
              <Row label="Đơn giá" value={money(line.price)} />
              {line.discount > 0 ? <Row label={`Giảm trên mỗi ${unit}`} value={`-${money(line.discount)}`} /> : null}
              {kind === 'order' && line.invoicedQty !== undefined ? (
                <Row label="Đã ra hóa đơn" value={`${qty(line.invoicedQty)}/${qty(line.quantity)}`} />
              ) : null}
              <Divider />
              <Row label="Thành tiền" value={`${money(line.total)} ₫`} strong />
              {line.note ? (
                <Txt variant="caption" color={C.muted} style={{ paddingBottom: 6 }}>
                  Ghi chú: {line.note}
                </Txt>
              ) : null}
            </Card>

            {history ? <PriceHistoryCard {...history} currentCode={currentCode} empty={historyEmpty} /> : null}
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

/** DocLineSheet của màn chi tiết: tự tải ảnh hàng hóa và lịch sử giá theo quyền. */
export function DocLineSheetHost({
  doc,
  line,
  visible,
  perms,
  onOpenProduct,
  onClose,
}: {
  doc: DocDetail;
  line: DocLine | null;
  visible: boolean;
  perms: DocLinePerms;
  onOpenProduct: (productId: number) => void;
  onClose: () => void;
}) {
  const productId = line?.productId ?? 0;
  // Lọc theo chi nhánh của chứng từ (không phải chi nhánh đang chọn); chứng từ không có chi nhánh = mọi chi nhánh.
  const history = useProductPriceHistory(doc.customer?.id, productId, perms.history && !!line, doc.branchId);
  const product = useProductDetail(productId, perms.product && !!line);
  const image = product.data?.images?.find((i) => !!i.image)?.image ?? null;

  return (
    <DocLineSheet
      visible={visible}
      kind={doc.kind}
      line={line}
      image={image}
      history={
        perms.history
          ? {
              rows: history.data ?? [],
              loading: history.isLoading,
              error: history.isError ? history.error : undefined,
              onRetry: () => void history.refetch(),
            }
          : undefined
      }
      currentCode={doc.kind === 'invoice' ? doc.code : undefined}
      historyEmpty={
        doc.branchId
          ? `Khách chưa mua món này tại ${doc.branchName || 'chi nhánh của chứng từ'}`
          : 'Khách chưa mua món này'
      }
      onOpenProduct={perms.product && productId > 0 ? () => onOpenProduct(productId) : undefined}
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  info: { paddingHorizontal: 16, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
