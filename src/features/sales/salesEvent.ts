import { useQuery } from '@tanstack/react-query';
import { http } from '@/core/http';
import { useSession } from '@/core/session';
import { useOrderEditMeta } from '../orders/editScope';
import type { ActiveSalesEvent, EventStock, EventStockRow } from './salesEventRules';
import { useSaleScope, useScopedCart } from './scope';

export {
  eventBannerMessage,
  eventStockProblem,
  sellingByProduct,
  type ActiveSalesEvent,
  type EventStock,
  type EventStockRow,
} from './salesEventRules';

const toMap = (rows: EventStockRow[] | null | undefined): EventStock =>
  new Map((rows ?? []).map((r) => [r.productId, { ...r, remaining: Number(r.remaining) || 0, received: Number(r.received) || 0 }]));

/**
 * Sự kiện đang áp cho giỏ đang mở (theo khách + chi nhánh) và tồn phiếu.
 * Đang sửa đơn/hóa đơn: tồn đã cộng lại SL của chính chứng từ đó.
 */
export function useSalesEventContext() {
  const { editing } = useSaleScope();
  const meta = useOrderEditMeta((s) => s.meta);
  const sessionBranchId = useSession((s) => s.branchId);
  const customerId = useScopedCart((s) => s.customer?.id ?? null);
  const branchId = editing ? (meta?.branchId ?? null) : sessionBranchId;
  const excludeOrderId = editing && meta?.kind === 'order' ? meta.docId : undefined;
  const excludeInvoiceId = editing && meta?.kind === 'invoice' ? meta.docId : undefined;

  const active = useQuery({
    queryKey: ['sales', 'event-active', customerId ?? 0, branchId ?? 0],
    enabled: !!customerId && !!branchId,
    queryFn: () => http.get<ActiveSalesEvent | null>('/sales-events/active', { customerId: customerId!, branchId: branchId! }),
    staleTime: 60_000,
  });
  const event = customerId && branchId ? (active.data ?? null) : null;

  const stock = useQuery({
    queryKey: ['sales', 'event-stock', event?.id ?? 0, excludeOrderId ?? 0, excludeInvoiceId ?? 0],
    enabled: !!event,
    queryFn: async () =>
      toMap(await http.get<EventStockRow[]>(`/sales-events/${event!.id}/stock`, { excludeOrderId, excludeInvoiceId })),
    staleTime: 10_000,
    // Nhiều người cùng bán ở sự kiện → tự làm mới tồn phiếu.
    refetchInterval: 30_000,
  });

  return {
    event,
    stock: event ? (stock.data ?? null) : null,
    /** Lấy tồn mới nhất ngay trước khi lưu; null = không có sự kiện. */
    fresh: async (): Promise<EventStock | null> => {
      if (!event) return null;
      const r = await stock.refetch();
      if (!r.data) throw new Error('Không tải được tồn phiếu sự kiện, vui lòng thử lại');
      return r.data;
    },
  };
}
