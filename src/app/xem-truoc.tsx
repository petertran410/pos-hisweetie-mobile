import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BranchPickerView } from '@/features/shell/BranchPickerScreen';
import { DashboardView } from '@/features/dashboard/DashboardView';
import type { DashBranch, TaskType } from '@/features/dashboard/api';
import { DEFAULT_DASH_FILTERS, type DashFilters } from '@/features/dashboard/model';
import { TaskListView } from '@/features/dashboard/TaskListScreen';
import {
  sampleBanks,
  sampleBranches,
  sampleCustomers,
  sampleDashboard,
  sampleDocCounts,
  sampleDocDetail,
  sampleInvoiceDetail,
  sampleInvoiceDraft,
  sampleInvoiceEdit,
  sampleOrderEdit,
  sampleOrderEditPromo,
  sampleDebtEntries,
  sampleDocRows,
  sampleRawCustomers,
  sampleReturnRows,
  sampleUnpaid,
  samplePackDetail,
  samplePackRows,
  samplePrintContent,
  sampleProducts,
  sampleRawProducts,
  sampleSalePerms,
  sampleStockMoves,
  sampleTasks,
  sampleUser,
} from '@/features/preview/sample';
import { InvoiceFromOrderView } from '@/features/orders/InvoiceFromOrderScreen';
import type { DocLine } from '@/features/orders/api';
import { DocLineSheet } from '@/features/orders/DocLineSheet';
import { OrderDetailView } from '@/features/orders/OrderDetailScreen';
import { OrderEditView } from '@/features/orders/OrderEditScreen';
import { ORDER_EDIT_SCOPE, startOrderEdit, useOrderEditMeta } from '@/features/orders/editScope';
import { OrdersView } from '@/features/orders/OrdersScreen';
import { DocFilterView } from '@/features/orders/DocFilterScreen';
import { DEFAULT_DOC_FILTERS, docFilterCount, filtersFor, type DocKind, type DocListFilters, type StatusFilter } from '@/features/orders/model';
import { printDocument } from '@/features/print/print';
import { CostScopeView } from '@/features/products/CostScopeModal';
import { newForm, toEditForm, type ProductForm } from '@/features/products/form';
import { ComponentPickerView, NamePickerView } from '@/features/products/PickerScreens';
import { ProductDetailView, type DetailTab, type LogData } from '@/features/products/ProductDetailScreen';
import { ProductFormView } from '@/features/products/ProductFormScreen';
import { ProductFilterView } from '@/features/products/ProductFilterScreen';
import { ProductsView } from '@/features/products/ProductsScreen';
import {
  DEFAULT_FILTERS,
  productPerms,
  toProductDetail,
  toProductRow,
  type ConditionBucket,
  type ProductFilters,
} from '@/features/products/model';
import { PrintPreviewView } from '@/features/print/PrintPreviewScreen';
import { addressToDelivery, cartSnapshot, cartTotals, EMPTY_CART, useCart } from '@/features/sales/cart';
import { CheckoutView } from '@/features/sales/CheckoutScreen';
import { CustomerPickerView } from '@/features/sales/CustomerPickerScreen';
import { DeliveryView } from '@/features/sales/DeliveryScreen';
import { DiscountView } from '@/features/sales/DiscountScreen';
import {
  closeDraft,
  draftLabel,
  draftOptions,
  DRAFTS_FULL_MESSAGE,
  newDraft,
  openBook,
  switchDraft,
  useDrafts,
} from '@/features/sales/drafts';
import { LineEditorView } from '@/features/sales/LineEditorScreen';
import { PriceBookView } from '@/features/sales/PriceBookScreen';
import { SaleScopeProvider } from '@/features/sales/scope';
import { enterPreviewSandbox } from '@/features/preview/sandbox';
import { SalesView, setProductQty } from '@/features/sales/SalesScreen';
import { SuccessView } from '@/features/sales/SuccessScreen';
import { MoreView } from '@/features/shell/MoreScreen';
import { TabBar } from '@/features/shell/TabBar';
import { TAB_DEFS } from '@/features/shell/tabs';
import { arrangeTabNavigation } from '@/features/shell/tabNavigation';
import LoginScreen from '@/features/auth/LoginScreen';
import { AddressFormView } from '@/features/customers/AddressFormScreen';
import { CustomerDetailView, type CustomerTab } from '@/features/customers/CustomerDetailScreen';
import { CustomerFilterView } from '@/features/customers/CustomerFilterScreen';
import { CustomerFormView } from '@/features/customers/CustomerFormScreen';
import { CustomersView } from '@/features/customers/CustomersScreen';
import { emptyAddress, newCustomerForm, toAddressForm, toCustomerForm, type AddressForm, type CustomerForm } from '@/features/customers/form';
import { PROVINCES, searchPlaces } from '@/features/customers/locations';
import {
  allocatePayment,
  availableCredit,
  customerPerms,
  DEFAULT_FILTERS as CUSTOMER_FILTERS,
  defaultOffsets,
  setInvoiceOffset,
  setInvoicePay,
  sumAmounts,
  toCustomerDetail,
  toCustomerRow,
  type CustomerFilters,
  type InvoiceAmounts,
} from '@/features/customers/model';
import { PaymentView } from '@/features/customers/PaymentScreen';
import { PackingDetailView } from '@/features/packing/PackingDetailScreen';
import { PackingFormView } from '@/features/packing/PackingFormScreen';
import { PackFilterView } from '@/features/packing/PackFilterScreen';
import { PackingListView } from '@/features/packing/PackingListScreen';
import {
  DEFAULT_PACK_FILTERS,
  newPackForm,
  packPerms,
  toPackForm,
  type PackFilters,
  type PackForm,
} from '@/features/packing/model';
import { PickList } from '@/features/customers/PickerScreens';
import { ActionCard, Page, TitleHeader, toast } from '@/ui';
import { KhoFormView } from '@/features/warehouse/KhoFormScreen';
import { KhoHomeView } from '@/features/warehouse/KhoHomeScreen';
import { newKhoForm, type KhoCreated, type KhoForm, type KhoType } from '@/features/warehouse/model';

const SCREENS = [
  { key: 'dang-nhap', title: 'Đăng nhập' },
  { key: 'tong-quan', title: 'Tổng quan' },
  { key: 'tong-quan-nv', title: 'Tổng quan (nhân viên, không xem lợi nhuận)' },
  { key: 'tong-quan-khoa', title: 'Tổng quan (chưa có quyền xem số liệu)' },
  { key: 'viec', title: 'Việc cần xử lý' },
  { key: 'them', title: 'Thêm' },
  { key: 'chi-nhanh', title: 'Chọn chi nhánh' },
  { key: 'ban-hang', title: 'Bán hàng' },
  { key: 'gio-hang', title: 'Giỏ hàng' },
  { key: 'gio-hang-trong', title: 'Giỏ hàng trống' },
  { key: 'khach', title: 'Chọn khách hàng' },
  { key: 'sua-hang', title: 'Sửa hàng trong giỏ' },
  { key: 'giao-hang', title: 'Giao hàng' },
  { key: 'giam-gia', title: 'Giảm giá và phí ship' },
  { key: 'bang-gia', title: 'Bảng giá' },
  { key: 'xong', title: 'Tạo đơn xong' },
  { key: 'phieu-in', title: 'Xem và in phiếu' },
  { key: 'don-hang', title: 'Đơn hàng' },
  { key: 'loc-don', title: 'Bộ lọc đơn hàng' },
  { key: 'chi-tiet-don', title: 'Chi tiết đơn' },
  { key: 'chi-tiet-hd', title: 'Chi tiết hóa đơn' },
  { key: 'xu-ly', title: 'Xử lý đơn hàng' },
  { key: 'xu-ly-km', title: 'Xử lý đơn có khuyến mãi' },
  { key: 'xu-ly-hd', title: 'Xử lý hóa đơn' },
  { key: 'tao-hd', title: 'Tạo hóa đơn từ đơn' },
  { key: 'hang-hoa', title: 'Hàng hóa' },
  { key: 'loc-hang', title: 'Bộ lọc hàng hóa' },
  { key: 'ct-hang', title: 'Chi tiết hàng hóa' },
  { key: 'ct-combo', title: 'Chi tiết combo' },
  { key: 'ct-sx', title: 'Chi tiết hàng sản xuất' },
  { key: 'them-hh', title: 'Thêm hàng hóa' },
  { key: 'sua-hh', title: 'Sửa hàng hóa' },
  { key: 'sua-combo', title: 'Sửa combo' },
  { key: 'sua-sx', title: 'Sửa hàng sản xuất' },
  { key: 'chon-nhom', title: 'Chọn nhóm hàng' },
  { key: 'chon-tp', title: 'Chọn thành phần' },
  { key: 'gia-von', title: 'Áp dụng giá vốn' },
  { key: 'khach-hang', title: 'Khách hàng' },
  { key: 'loc-kh', title: 'Bộ lọc khách hàng' },
  { key: 'ct-kh', title: 'Chi tiết khách (có khách con)' },
  { key: 'ct-kh-con', title: 'Chi tiết khách con' },
  { key: 'them-kh', title: 'Thêm khách hàng' },
  { key: 'sua-kh', title: 'Sửa khách hàng' },
  { key: 'dia-chi-kh', title: 'Sửa địa chỉ khách' },
  { key: 'chon-tinh', title: 'Chọn tỉnh / thành' },
  { key: 'thu-no', title: 'Thu nợ' },
  { key: 'bao-don', title: 'Báo đơn' },
  { key: 'loc-bao-don', title: 'Bộ lọc báo đơn' },
  { key: 'ct-bao-don', title: 'Chi tiết phiếu giao hàng' },
  { key: 'tao-giao-hang', title: 'Tạo phiếu giao hàng' },
  { key: 'tao-loading', title: 'Tạo phiếu loading' },
  { key: 'phieu-kho', title: 'Phiếu kho' },
  { key: 'pk-tien-mat', title: 'Phiếu tiền mặt kho' },
  { key: 'pk-chi-khac', title: 'Khoản chi khác' },
  { key: 'pk-xang-dau', title: 'Phiếu xăng dầu' },
  { key: 'pk-cham-soc-xe', title: 'Phiếu chăm sóc xe' },
] as const;

const PREVIEW_NOW = Date.now();
const KHO_RECENT_SAMPLE: KhoCreated[] = [
  { id: 12, code: 'PCK000112', type: 'xang-dau', amount: 500_000, branchName: 'Kho mẫu Hà Nội', createdAt: new Date(PREVIEW_NOW - 20 * 60_000).toISOString() },
  { id: 11, code: 'TMK000045', type: 'tien-mat', amount: 850_000, branchName: 'Kho mẫu Hà Nội', createdAt: new Date(PREVIEW_NOW - 95 * 60_000).toISOString() },
];

/** Phiếu kho mẫu cho từng loại (xem trước). */
function sampleKhoForm(type: KhoType): KhoForm {
  const base = newKhoForm(type, 6, { id: 3, name: 'Trần Văn Nam' });
  const img = (key: string, kind: string, state: 'done' | 'uploading' = 'done') => ({
    key,
    kind,
    uri: `https://example.com/uploads/bao-don/chi-phi/${key}.jpg`,
    url: state === 'done' ? `/uploads/bao-don/chi-phi/${key}.jpg` : null,
    state,
    name: `${key}.jpg`,
    type: 'image/jpeg',
    size: 182_000,
  });
  if (type === 'tien-mat')
    return { ...base, amount: 850_000, customers: [{ id: 1, name: 'Quán mẫu Trà Mây', code: 'KH000123' }], description: 'Thu tiền HD000301', files: [img('tm-1', 'EVIDENCE')] };
  if (type === 'chi-khac')
    return { ...base, expenseItem: 'Mua bao bì, CCDC phục vụ đóng gói hàng hóa: carton, xốp, băng keo...', quantity: 4, unitPrice: 15_000, description: 'Mua 4 cuộn băng keo đóng hàng', files: [img('ck-1', 'EVIDENCE')] };
  if (type === 'xang-dau')
    return { ...base, vehicleId: 1, amount: 500_000, unitPrice: 20_500, odo: 120_350, location: 'Cây xăng mẫu Cầu Giấy', files: [img('xd-1', 'PUMP_METER'), img('xd-2', 'INVOICE', 'uploading')] };
  return { ...base, vehicleId: 1, amount: 250_000, serviceTypes: ['Rửa xe', 'Thay nhớt'], dueAt: '2027-01-31', files: [img('cs-1', 'PHOTO')] };
}

/** Form mẫu theo màn xem trước. */
function sampleForm(key: string): ProductForm | null {
  if (key === 'them-hh') return newForm(2);
  const id = { 'sua-hh': 1, 'sua-combo': 3, 'sua-sx': 4 }[key];
  const r = sampleRawProducts.find((x) => x.id === id);
  return r ? toEditForm(r, 1) : null;
}

const productDetailKey: Record<string, number> = { 'ct-hang': 1, 'ct-combo': 3, 'ct-sx': 4 };

const sampleLogs = (rows = sampleStockMoves): LogData => ({
  rows,
  total: rows.length + 12,
  loading: false,
  hasMore: true,
  loadingMore: false,
  onMore: () => toast.info('Chỉ là bản xem trước'),
  onRetry: () => {},
});

/** Giỏ mẫu cho các màn bán hàng. */
function seedCart() {
  if (useCart.getState().lines.length) return;
  const c = sampleCustomers[0];
  useCart.setState({
    mode: 'invoice',
    customer: c,
    delivery: addressToDelivery(c),
    lines: [
      // Dòng đầu là mã có GTGT dòng, chưa chọn (màn "sua-hang" mở dòng đầu).
      { rowId: 'v', product: sampleProducts[6], quantity: 2, price: 120_000, discount: 0, note: '' },
      { rowId: 'a', product: sampleProducts[0], quantity: 2, price: 185_000, discount: 15_000, note: '' },
      { rowId: 'b', product: sampleProducts[1], quantity: 6, price: 96_000, discount: 0, note: 'Giao trước 10h' },
      { rowId: 'c', product: sampleProducts[3], quantity: 1, price: 65_000, discount: 0, note: '' },
    ],
    payKind: 'transfer',
    paidAmount: 500_000,
    accountId: 1,
  });
}

/** Đơn nháp mẫu: Đơn 1 là giỏ đang có, Đơn 2 của khách khác. */
function seedDrafts() {
  if (useDrafts.getState().drafts.length) return;
  const other = sampleCustomers[1] ?? sampleCustomers[0];
  const p = sampleProducts[2];
  openBook({
    activeId: 'mau-1',
    drafts: [
      { id: 'mau-1', no: 1, cart: cartSnapshot(useCart.getState()) },
      {
        id: 'mau-2',
        no: 2,
        cart: {
          ...EMPTY_CART,
          customer: other,
          delivery: addressToDelivery(other),
          lines: [{ rowId: 'x', product: p, quantity: 1, price: p.basePrice, discount: 0, note: '' }],
        },
      },
    ],
  });
}

const noop = () => toast.info('Chỉ là bản xem trước');
const { visible: tabs, overflow: hiddenTabs } = arrangeTabNavigation(TAB_DEFS);

function FakeTabBar({ active }: { active: string }) {
  const names = [...tabs.map((t) => t.key), 'them'];
  return (
    <TabBar
      tabs={tabs}
      state={{ index: Math.max(0, names.indexOf(active)), routes: names.map((n) => ({ key: n, name: n })) }}
      emitter={{ emit: () => ({ defaultPrevented: false }) } as never}
      navigateToTab={noop}
      descriptors={{} as never}
      insets={{ top: 0, bottom: 0, left: 0, right: 0 }}
    />
  );
}

/**
 * Trang xem trước giao diện bằng dữ liệu mẫu — CHỈ khi dev (để chụp ảnh kiểm
 * tra trên trình duyệt). Bản phát hành chuyển thẳng về trang chính.
 */
export default function PreviewScreen() {
  const { man } = useLocalSearchParams<{ man?: string }>();
  const [dashFilters, setDashFilters] = useState<DashFilters>(DEFAULT_DASH_FILTERS);
  const [dashBranch, setDashBranch] = useState<DashBranch>(sampleBranches[0].id);
  const [task, setTask] = useState<TaskType>('orders');
  const [search, setSearch] = useState('');
  const [docKind, setDocKind] = useState<DocKind>('order');
  const [docStatus, setDocStatus] = useState<StatusFilter>('all');
  const [docFilters, setDocFilters] = useState<DocListFilters>(DEFAULT_DOC_FILTERS);
  const lines = useCart((st) => st.lines);
  const cart = useCart();
  const draftBook = useDrafts();
  const activeDraft = draftBook.drafts.find((d) => d.id === draftBook.activeId);

  const editMeta = useOrderEditMeta((st) => st.meta);
  const [productFilters, setProductFilters] = useState<ProductFilters>(DEFAULT_FILTERS);
  const [detailTab, setDetailTab] = useState<DetailTab>('info');
  const [bucket, setBucket] = useState<ConditionBucket>('DAMAGED');
  const productPermsAll = productPerms(sampleUser);
  const [previewForm, setPreviewForm] = useState<{ key: string; form: ProductForm } | null>(null);
  const [customerFilters, setCustomerFilters] = useState<CustomerFilters>(CUSTOMER_FILTERS);
  const [customerTab, setCustomerTab] = useState<CustomerTab>('info');
  const [customerForm, setCustomerForm] = useState<{ key: string; form: CustomerForm } | null>(null);
  const [addressForm, setAddressForm] = useState<AddressForm>(() =>
    toAddressForm({
      ...sampleRawCustomers[0].addresses?.[0],
      cityCode: '79',
      cityName: 'Thành phố Hồ Chí Minh',
      districtCode: '760',
      districtName: 'Quận 1',
      wardCode: '26734',
      wardName: 'Phường Bến Thành',
    }),
  );
  const [payAmount, setPayAmount] = useState(0);
  const [payManual, setPayManual] = useState<InvoiceAmounts | null>(null);
  const [payOffsets, setPayOffsets] = useState<InvoiceAmounts | null>(null);
  const [payAllocate, setPayAllocate] = useState(true);
  const [payMethod, setPayMethod] = useState<'cash' | 'transfer'>('cash');
  const customerPermsAll = customerPerms(sampleUser);
  const packPermsAll = packPerms(sampleUser);
  const [packFilters, setPackFilters] = useState<PackFilters>(DEFAULT_PACK_FILTERS);
  const [packForm, setPackForm] = useState<{ key: string; form: PackForm } | null>(null);
  const [docLine, setDocLine] = useState<DocLine | null>(null);
  const [docLineOpen, setDocLineOpen] = useState(false);
  const [khoForm, setKhoForm] = useState<{ key: string; form: KhoForm } | null>(null);

  // Phải chạy trước khi nạp dữ liệu mẫu: rời trang thì giỏ / đơn nháp / đơn đang xử lý trở lại như cũ.
  useEffect(() => (__DEV__ ? enterPreviewSandbox() : undefined), []);

  useEffect(() => {
    // Bản phát hành: link hisweetiepos://xem-truoc không được nạp dữ liệu mẫu vào giỏ / đơn đang sửa.
    if (!__DEV__) return;
    if (man && ['gio-hang', 'sua-hang', 'giao-hang', 'giam-gia'].includes(man)) seedCart();
    if (man === 'ban-hang' || man === 'gio-hang') seedDrafts();
    if (man === 'xu-ly') startOrderEdit(sampleOrderEdit.cart, sampleOrderEdit.meta);
    if (man === 'xu-ly-km') startOrderEdit(sampleOrderEditPromo.cart, sampleOrderEditPromo.meta);
    if (man === 'xu-ly-hd') startOrderEdit(sampleInvoiceEdit.cart, sampleInvoiceEdit.meta);
  }, [man]);

  if (!__DEV__) return <Redirect href="/" />;

  const toView = (key: string) => () => router.setParams({ man: key });

  if (man === 'dang-nhap') return <LoginScreen />;
  if (man === 'tong-quan' || man === 'tong-quan-nv' || man === 'tong-quan-khoa') {
    // Nhân viên: có quyền xem tổng quan nhưng không phải Admin → ẩn lợi nhuận, nợ nhà cung cấp.
    const dashUser =
      man === 'tong-quan'
        ? sampleUser
        : {
            ...sampleUser,
            roles: ['Nhân viên bán hàng'],
            permissions: man === 'tong-quan-nv' ? ['dashboard:view', 'invoices:create', 'invoices:view', 'customers:view'] : ['invoices:create'],
          };
    return (
      <View style={{ flex: 1 }}>
        <DashboardView
          user={dashUser}
          branches={sampleBranches}
          branch={dashBranch}
          onBranchChange={setDashBranch}
          filters={dashFilters}
          onFilters={(patch) => setDashFilters((cur) => ({ ...cur, ...patch }))}
          data={sampleDashboard}
          onOpenAccount={() => router.setParams({ man: 'them' })}
          onOpenTask={() => router.setParams({ man: 'viec' })}
        />
        <FakeTabBar active="tong-quan" />
      </View>
    );
  }
  if (man === 'viec')
    return (
      <TaskListView
        type={task}
        onTypeChange={setTask}
        rows={task === 'orders' ? sampleTasks : []}
        counts={sampleDashboard.counts.data}
      />
    );
  if (man === 'them')
    return (
      <View style={{ flex: 1 }}>
        <MoreView
          user={sampleUser}
          branchName={sampleBranches[0].name}
          canSwitchBranch
          hiddenTabKeys={hiddenTabs.map((tab) => tab.key)}
          onOpenBranch={() => router.setParams({ man: 'chi-nhanh' })}
          onOpen={(key, href) => (href ? router.setParams({ man: key }) : noop())}
          onSignOut={noop}
          update={{ pending: true, busy: false, runningSince: new Date(), onCheck: noop, onApply: noop }}
        />
        <FakeTabBar active="them" />
      </View>
    );
  if (man === 'ban-hang') {
    const t = cartTotals(cart);
    const q = search.trim().toLowerCase();
    return (
      <View style={{ flex: 1 }}>
        <SalesView
          search={search}
          onSearch={setSearch}
          products={sampleProducts.filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q))}
          priceOf={(p) => p.basePrice}
          qtyInCart={(id) => lines.filter((l) => l.product.id === id).reduce((n, l) => n + l.quantity, 0)}
          showStock
          priceBookName={null}
          onOpenPriceBook={toView('bang-gia')}
          onScan={noop}
          onAdd={(p) => useCart.getState().add(p, p.basePrice)}
          onSetQty={(p, n) => setProductQty(p.id, n)}
          onEditLine={toView('sua-hang')}
          onRemove={(p) => useCart.getState().removeProduct(p.id)}
          cartCount={t.itemCount}
          cartTotal={t.total}
          onOpenCart={toView('gio-hang')}
          drafts={
            draftBook.drafts.length
              ? {
                  options: draftOptions(draftBook, cart),
                  value: draftBook.activeId,
                  onChange: switchDraft,
                  onAdd: () => {
                    if (newDraft() === 'full') toast.info(DRAFTS_FULL_MESSAGE);
                  },
                  // Bản web không hiện hộp hỏi: xóa luôn để xem kết quả.
                  onRemove: (id) => closeDraft(id),
                }
              : undefined
          }
        />
        <FakeTabBar active="ban-hang" />
      </View>
    );
  }
  if (man === 'gio-hang' || man === 'gio-hang-trong')
    return (
      <View style={{ flex: 1 }}>
        <CheckoutView
          perms={sampleSalePerms}
          bankAccounts={sampleBanks}
          promotions={[{ promotionId: 1, name: 'Mua 10 tặng 1 (mẫu)', autoApply: true }]}
          onSubmit={toView('xong')}
          onOpenCustomer={toView('khach')}
          onViewCustomer={toView('ct-kh')}
          onCreateCustomer={toView('them-kh')}
          onEditCustomer={toView('sua-kh')}
          onOpenLine={toView('sua-hang')}
          onOpenDelivery={toView('giao-hang')}
          onOpenDiscount={toView('giam-gia')}
          onAddMore={toView('ban-hang')}
          onClear={() => useCart.getState().reset()}
          draftName={activeDraft ? draftLabel(activeDraft) : null}
          manyDrafts={draftBook.drafts.length > 1}
        />
        <FakeTabBar active="ban-hang" />
      </View>
    );
  if (man === 'khach')
    return (
      <CustomerPickerView
        search={search}
        onSearch={setSearch}
        customers={sampleCustomers}
        selectedId={cart.customer?.id}
        showDebt
        onPick={(c) => {
          useCart.getState().setCustomer(c);
          toView(lines.length ? 'gio-hang' : 'gio-hang-trong')();
        }}
      />
    );
  if (man === 'sua-hang' && lines[0])
    return (
      <LineEditorView
        line={lines[0]}
        perms={sampleSalePerms}
        onOpenProduct={noop}
        stock={[
          { key: 'onHand', label: 'Tồn', value: 1565 },
          { key: 'customerOrdered', label: 'KH đặt', value: 4868 },
          { key: 'supplierOrdered', label: 'Đặt NCC', value: 19200 },
          { key: 'inTransit', label: 'Đang đi đường', value: 0 },
          { key: 'promo', label: 'Tồn KM', value: undefined },
        ]}
        history={{
          rows: [
            { code: 'HD117894', date: '2026-07-04T03:00:00.000Z', finalPrice: 59_400, discount: 0, quantity: 6000 },
            { code: 'HD112003', date: '2026-05-12T03:00:00.000Z', finalPrice: 61_000, discount: 1_600, quantity: 2400 },
          ],
          loading: false,
          onRetry: noop,
        }}
        onSave={toView('gio-hang')}
        onDuplicate={(patch) => {
          const cart = useCart.getState();
          cart.updateLine(lines[0].rowId, patch);
          cart.duplicate(lines[0].rowId);
          toView('gio-hang')();
        }}
        onRemove={noop}
      />
    );
  if (man === 'giao-hang')
    return <DeliveryView customer={cart.customer} initial={cart.delivery} onSave={toView('gio-hang')} />;
  if (man === 'giam-gia')
    return (
      <DiscountView
        subtotal={cartTotals(cart).subtotal}
        initialDiscount={cart.orderDiscount}
        initialShipping={cart.shippingFee}
        canDiscount
        shippingHistory={{
          rows: [
            { code: 'HD118402', date: '2026-11-21T03:00:00.000Z', amount: 35_000 },
            { code: 'HD117894', date: '2026-11-04T03:00:00.000Z', amount: 30_000 },
            { code: 'HD112003', date: '2026-10-12T03:00:00.000Z', amount: 50_000 },
          ],
          loading: false,
          onRetry: noop,
        }}
        onSave={toView('gio-hang')}
      />
    );
  if (man === 'bang-gia')
    return (
      <PriceBookView
        books={[
          { id: 3, name: 'Bảng giá đại lý (mẫu)' },
          { id: 4, name: 'Bảng giá khách sỉ (mẫu)' },
        ]}
        selectedId={0}
        onPick={toView('ban-hang')}
      />
    );
  if (man === 'xong')
    return (
      <SuccessView
        sale={{
          kind: 'order',
          id: 1,
          code: 'DH000123',
          total: 1_041_000,
          customerName: sampleCustomers[0].name,
          notes: [],
          stockWarnings: [
            'Sản phẩm Trà đen mẫu 1kg không đủ tồn kho (Có: 0, Cần: 2)',
            'Sản phẩm Siro đào mẫu 2,5L không đủ tồn kho (Có: 3, Cần: 6)',
            'Sản phẩm Thạch dừa mẫu 2,2kg (12 hũ/thùng) không đủ tồn kho (Có: 0, Cần: 1)',
            'Sản phẩm Bột sữa béo mẫu 1kg không đủ tồn kho (Có: 0, Cần: 1)',
            'Sản phẩm Ly nhựa mẫu 500ml (50 cái) không đủ tồn kho (Có: 0, Cần: 4)',
            'Sản phẩm Trân châu đen mẫu 3kg không đủ tồn kho (Có: 0, Cần: 1)',
          ],
        }}
        canPrint
        onPrint={toView('phieu-in')}
        onNew={toView('ban-hang')}
      />
    );
  if (man === 'don-hang')
    return (
      <View style={{ flex: 1 }}>
        <OrdersView
          kinds={['order', 'invoice']}
          kind={docKind}
          onKind={setDocKind}
          filters={{ ...filtersFor(docKind, docFilters), search, status: docStatus }}
          onSearch={setSearch}
          onStatus={setDocStatus}
          onPeriod={(period) => setDocFilters((f) => ({ ...f, period }))}
          filterCount={docFilterCount(docKind, docFilters)}
          onOpenFilters={toView('loc-don')}
          rows={docStatus === 'all' ? sampleDocRows : sampleDocRows.filter((r) => r.status === 5)}
          total={docStatus === 'all' ? 24 : 5}
          counts={sampleDocCounts}
          onCreate={() => {
            seedDrafts();
            if (newDraft() === 'full') {
              toast.info(DRAFTS_FULL_MESSAGE);
              return toView('ban-hang')();
            }
            toView('gio-hang-trong')();
          }}
          onOpen={toView('chi-tiet-don')}
        />
        <FakeTabBar active="don-hang" />
      </View>
    );
  if (man === 'loc-don')
    return (
      <DocFilterView
        kind={docKind}
        draft={docFilters}
        staff={{ items: [{ id: 1, name: 'Nguyễn Thị Lan' }, { id: 3, name: 'Trần Văn Nam' }], loading: false }}
        ownOnly={false}
        onChange={(patch) => setDocFilters((f) => ({ ...f, ...patch }))}
        onApply={toView('don-hang')}
        onReset={() => setDocFilters((f) => ({ ...DEFAULT_DOC_FILTERS, period: f.period }))}
        onCancel={toView('don-hang')}
      />
    );
  if (man === 'chi-tiet-don' || man === 'chi-tiet-hd') {
    const doc = man === 'chi-tiet-hd' ? sampleInvoiceDetail : sampleDocDetail;
    return (
      <>
        <OrderDetailView
          doc={doc}
          canPrint
          onPrint={toView('phieu-in')}
          onOpenOrder={noop}
          onOpenInvoice={noop}
          onViewCustomer={toView('ct-kh')}
          onOpenLine={(l) => {
            setDocLine(l);
            setDocLineOpen(true);
          }}
          onEditCustomer={toView('sua-kh')}
          actions={{
            canProcess: true,
            onProcess: toView(man === 'chi-tiet-hd' ? 'xu-ly-hd' : 'xu-ly'),
            canChangeStatus: true,
            canComplete: true,
            canCancel: true,
            onChangeStatus: noop,
            onComplete: noop,
            onCancel: noop,
          }}
        />
        <DocLineSheet
          visible={docLineOpen}
          kind={doc.kind}
          line={docLine}
          history={{
            rows: [
              { code: doc.kind === 'invoice' ? doc.code : 'HD000198', date: '2026-11-21T03:00:00.000Z', finalPrice: 170_000, discount: 15_000, quantity: 3 },
              { code: 'HD000187', date: '2026-11-04T03:00:00.000Z', finalPrice: 185_000, discount: 0, quantity: 2 },
              { code: 'HD000152', date: '2026-10-12T03:00:00.000Z', finalPrice: 180_000, discount: 5_000, quantity: 5 },
            ],
            loading: false,
            onRetry: noop,
          }}
          currentCode={doc.kind === 'invoice' ? doc.code : undefined}
          historyEmpty={`Khách chưa mua món này tại ${doc.branchName ?? 'chi nhánh của chứng từ'}`}
          onOpenProduct={noop}
          onClose={() => setDocLineOpen(false)}
        />
      </>
    );
  }
  if ((man === 'xu-ly' || man === 'xu-ly-km' || man === 'xu-ly-hd') && editMeta)
    return (
      <SaleScopeProvider value={ORDER_EDIT_SCOPE}>
        <OrderEditView
          meta={editMeta}
          perms={sampleSalePerms}
          canInvoice
          busy={null}
          bankAccounts={sampleBanks}
          onSave={noop}
          onInvoice={toView('tao-hd')}
          onOpenCustomer={noop}
          onViewCustomer={toView('ct-kh')}
          onEditCustomer={toView('sua-kh')}
          onOpenLine={noop}
          onOpenDelivery={noop}
          onOpenDiscount={noop}
          onOpenPriceBook={noop}
          onAddMore={noop}
        />
      </SaleScopeProvider>
    );
  if (man === 'tao-hd')
    return <InvoiceFromOrderView draft={sampleInvoiceDraft} perms={{ viewPayment: true, editPayment: true }} onSubmit={noop} />;
  if (man === 'phieu-in')
    return (
      <PrintPreviewView
        title="Phiếu đặt hàng"
        html={printDocument({ content: samplePrintContent, paperSize: 'A5', landscape: false }, { screen: true })}
        pageWidth={559}
        onPrint={noop}
        onChangePrinter={noop}
        onSendPdf={noop}
        onSendImage={noop}
      />
    );
  if (man === 'hang-hoa') {
    const q = search.trim().toLowerCase();
    const rows = sampleRawProducts
      .map((r) => toProductRow(r, 1))
      .filter((r) => productFilters.status === 'all' || r.isActive === (productFilters.status === 'active'))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
    return (
      <ProductsView
        perms={productPermsAll}
        search={search}
        onSearch={setSearch}
        filters={productFilters}
        onStatus={(status) => setProductFilters((f) => ({ ...f, status }))}
        onSort={(sort) => setProductFilters((f) => ({ ...f, sort }))}
        onOpenFilters={toView('loc-hang')}
        onCreate={noop}
        rows={rows}
        total={rows.length}
        onOpen={(r) => router.setParams({ man: r.type === 1 ? 'ct-combo' : r.type === 4 ? 'ct-sx' : 'ct-hang' })}
      />
    );
  }
  if (man === 'loc-hang')
    return (
      <ProductFilterView
        draft={productFilters}
        onChange={(patch) => setProductFilters((f) => ({ ...f, ...patch }))}
        categories={{
          parent: { items: [{ id: 1, name: 'Nguyên liệu mẫu' }, { id: 2, name: 'Bao bì mẫu' }], loading: false },
          middle: { items: [{ id: 3, name: 'Trong nước' }, { id: 4, name: 'Nhập khẩu' }], loading: false },
          child: {
            items: ['Trà', 'Siro', 'Bột', 'Thạch', 'Trân châu', 'Ly', 'Ống hút', 'Nắp', 'Sữa', 'Kem', 'Topping', 'Hương liệu', 'Thành phẩm'].map(
              (name, i) => ({ id: 10 + i, name }),
            ),
            loading: false,
          },
        }}
        trademarks={{ items: [{ id: 1, name: 'Thương hiệu mẫu' }], loading: false }}
        onApply={toView('hang-hoa')}
        onReset={() => setProductFilters((f) => ({ ...DEFAULT_FILTERS, status: f.status, sort: f.sort }))}
        onCancel={toView('hang-hoa')}
      />
    );
  if (man && productDetailKey[man]) {
    const rawProduct = sampleRawProducts.find((r) => r.id === productDetailKey[man]) ?? sampleRawProducts[0];
    return (
      <ProductDetailView
        d={toProductDetail(rawProduct, 1)}
        perms={productPermsAll}
        branchId={1}
        tab={detailTab}
        onTab={setDetailTab}
        logBranchName={sampleBranches[0].name}
        card={sampleLogs()}
        condition={{
          summary: { onHand: 42, good: 35, damaged: 2, nearExpiry: 5, promo: 0 },
          bucket,
          onBucket: setBucket,
          logs: sampleLogs([]),
        }}
        onOpenInvoice={noop}
        onEdit={noop}
        onToggleActive={noop}
      />
    );
  }
  if (man && ['them-hh', 'sua-hh', 'sua-combo', 'sua-sx'].includes(man)) {
    const current = previewForm?.key === man ? previewForm.form : sampleForm(man);
    if (!current) return null;
    return (
      <ProductFormView
        form={current}
        editing={man !== 'them-hh'}
        code={current.code}
        perms={productPermsAll}
        onChange={(patch) =>
          setPreviewForm({ key: man, form: { ...current, ...(typeof patch === 'function' ? patch(current) : patch) } })
        }
        onPickImages={noop}
        onPick={toView('chon-nhom')}
        onAddComponent={toView('chon-tp')}
        onSave={toView('gia-von')}
      />
    );
  }
  if (man === 'chon-nhom')
    return (
      <NamePickerView
        title="Danh mục"
        items={['Trà', 'Siro', 'Bột', 'Thạch', 'Trân châu', 'Ly'].map((name, i) => ({ id: i + 1, name }))}
        selected="Siro"
        clearLabel="Bỏ chọn danh mục"
        onPick={toView('sua-hh')}
        onCreate={noop}
      />
    );
  if (man === 'chon-tp')
    return (
      <ComponentPickerView
        title="Thêm thành phần"
        search={search}
        onSearch={setSearch}
        items={sampleRawProducts.filter((r) => r.type !== 1)}
        added={[1]}
        branchId={1}
        showCost
        onPick={noop}
      />
    );
  if (man === 'gia-von') return <CostScopeView branches={sampleBranches} currentBranchId={1} onCancel={toView('sua-hh')} onConfirm={noop} />;
  if (man === 'khach-hang') {
    const q = search.trim().toLowerCase();
    const rows = sampleRawCustomers
      .map(toCustomerRow)
      .filter((r) => customerFilters.status === 'all' || r.isActive === (customerFilters.status === 'active'))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
    return (
      <CustomersView
        perms={customerPermsAll}
        search={search}
        onSearch={setSearch}
        filters={customerFilters}
        onStatus={(status) => setCustomerFilters((f) => ({ ...f, status }))}
        onSort={(sort) => setCustomerFilters((f) => ({ ...f, sort }))}
        onOpenFilters={toView('loc-kh')}
        onCreate={toView('them-kh')}
        rows={rows}
        totals={{ count: 1284, totalDebt: 86_450_000, totalPurchased: 0 }}
        onOpen={(r) => router.setParams({ man: r.isChild ? 'ct-kh-con' : 'ct-kh' })}
      />
    );
  }
  if (man === 'loc-kh')
    return (
      <CustomerFilterView
        draft={customerFilters}
        onChange={(patch) => setCustomerFilters((f) => ({ ...f, ...patch }))}
        showDebt
        groups={{ items: ['Khách sỉ', 'Khách lẻ', 'Đại lý', 'Quán trà', 'Online'].map((name, i) => ({ id: i + 1, name })), loading: false }}
        onApply={toView('khach-hang')}
        onReset={() => setCustomerFilters((f) => ({ ...CUSTOMER_FILTERS, status: f.status, sort: f.sort }))}
        onCancel={toView('khach-hang')}
      />
    );
  if (man === 'ct-kh' || man === 'ct-kh-con') {
    const raw = man === 'ct-kh' ? sampleRawCustomers[0] : sampleRawCustomers[2];
    const docs = (kind: DocKind) => ({
      rows: sampleDocRows.map((r) => (kind === 'invoice' ? { ...r, code: r.code.replace('DH', 'HD'), status: [3, 7, 1, 2, 6][r.id % 5] } : r)),
      total: 24,
      loading: false,
      hasMore: true,
      loadingMore: false,
      onMore: noop,
      onRetry: noop,
    });
    return (
      <CustomerDetailView
        d={toCustomerDetail(raw)}
        perms={customerPermsAll}
        tab={customerTab}
        onTab={setCustomerTab}
        invoices={docs('invoice')}
        returns={{ rows: sampleReturnRows, total: 2, loading: false, hasMore: false, loadingMore: false, onMore: noop, onRetry: noop }}
        orders={docs('order')}
        debt={{ entries: sampleDebtEntries, loading: false, onRetry: noop, withChildren: true, onWithChildren: noop }}
        onEdit={toView('sua-kh')}
        onSaveNote={noop}
        onAddAddress={toView('dia-chi-kh')}
        onAddressPress={toView('dia-chi-kh')}
        onOpenDoc={noop}
        onOpenCustomer={(id) => router.setParams({ man: id === 21 ? 'ct-kh' : 'ct-kh-con' })}
        onCollect={toView('thu-no')}
        onToggleActive={noop}
      />
    );
  }
  if (man === 'them-kh' || man === 'sua-kh') {
    const current =
      customerForm?.key === man
        ? customerForm.form
        : man === 'them-kh'
          ? newCustomerForm()
          : toCustomerForm(sampleRawCustomers[0], { id: 7, name: 'Nguyễn Thị Lan' });
    return (
      <CustomerFormView
        form={current}
        editing={man === 'sua-kh'}
        code={current.code}
        perms={customerPermsAll}
        hasChildren={man === 'sua-kh'}
        onChange={(patch) => setCustomerForm({ key: man, form: { ...current, ...patch } })}
        onPick={noop}
        onAddress={toView('dia-chi-kh')}
        onLookupTax={noop}
        onSave={noop}
        onBack={man === 'them-kh' ? toView('gio-hang-trong') : undefined}
      />
    );
  }
  if (man === 'dia-chi-kh')
    return (
      <AddressFormView
        address={addressForm}
        isNew={false}
        lockedDefault={!!addressForm.isDefault}
        onChange={(patch) => setAddressForm((a) => ({ ...a, ...patch }))}
        onPick={(level) => (level === 'newCity' ? router.setParams({ man: 'chon-tinh' }) : noop())}
        onSave={noop}
        onDelete={noop}
        onCancel={() => setAddressForm(emptyAddress(false))}
      />
    );
  if (man === 'chon-tinh')
    return (
      <PickList
        title="Tỉnh / thành phố"
        placeholder="Tìm tỉnh, thành phố"
        items={searchPlaces(PROVINCES, search).map((p) => ({ key: p.code, title: p.name }))}
        selected={['79']}
        search={search}
        onSearch={setSearch}
        empty="Thử gõ tên khác."
        onPick={toView('dia-chi-kh')}
      />
    );
  if (man === 'thu-no') {
    const credit = availableCredit(sampleUnpaid, 1_550_000);
    const offsets = payOffsets ?? (payAmount > 0 ? defaultOffsets(sampleUnpaid, credit) : {});
    const payments = payAllocate ? (payManual ?? allocatePayment(payAmount, sampleUnpaid, offsets)) : {};
    return (
      <PaymentView
        name="Chuỗi mẫu Trà Mây"
        debt={1_550_000}
        hasChildren
        amount={payAmount}
        onAmount={(n) => {
          setPayAmount(n);
          setPayManual(null);
        }}
        method={payMethod}
        onMethod={setPayMethod}
        accounts={sampleBanks}
        accountId={1}
        onAccount={noop}
        note=""
        onNote={noop}
        invoices={sampleUnpaid}
        allocate={payAllocate}
        onAllocate={(v) => {
          setPayAllocate(v);
          setPayManual(null);
        }}
        payments={payments}
        onPay={(invId, n) => {
          const next = setInvoicePay(sampleUnpaid, payments, offsets, invId, n);
          setPayManual(next);
          setPayAmount(Math.max(0, payAmount + sumAmounts(next) - sumAmounts(payments)));
        }}
        onClearPayments={() => {
          setPayManual({});
          setPayAmount(Math.max(0, payAmount - sumAmounts(payments)));
        }}
        credit={credit}
        offsets={offsets}
        onOffset={(invId, n) => setPayOffsets(setInvoiceOffset(sampleUnpaid, offsets, credit, invId, n))}
        onSubmit={noop}
        onCancel={toView('ct-kh')}
      />
    );
  }
  if (man === 'bao-don')
    return (
      <PackingListView
        perms={packPermsAll}
        search={search}
        onSearch={setSearch}
        filters={packFilters}
        onType={(type) => setPackFilters((f) => ({ ...f, type }))}
        onPeriod={(period) => setPackFilters((f) => ({ ...f, period }))}
        onOpenFilters={toView('loc-bao-don')}
        onClearCashWarning={() => setPackFilters((f) => ({ ...f, cashWarning: false }))}
        onCreate={(t) => router.setParams({ man: t === 'loading' ? 'tao-loading' : 'tao-giao-hang' })}
        overview={{ stats: { total: 42, delivered: 30, pending: 12 }, onPress: noop }}
        rows={samplePackRows.filter((r) => (packFilters.type === 'all' || r.type === packFilters.type) && (!packFilters.cashWarning || !!r.cashWarning))}
        total={samplePackRows.length}
        onOpen={toView('ct-bao-don')}
      />
    );
  if (man === 'loc-bao-don')
    return <PackFilterView draft={packFilters} branches={sampleBranches} branchId={1} onChange={(patch) => setPackFilters((f) => ({ ...f, ...patch }))} onApply={toView('bao-don')} onReset={noop} onCancel={toView('bao-don')} />;
  if (man === 'ct-bao-don')
    return <PackingDetailView detail={samplePackDetail} perms={packPermsAll} onEdit={toView('tao-giao-hang')} onCancel={noop} onResend={noop} onOpenDoc={noop} />;
  if (man === 'tao-giao-hang' || man === 'tao-loading') {
    const seed =
      man === 'tao-giao-hang'
        ? {
            ...toPackForm(samplePackDetail),
            // Phiếu mới: hình thức thanh toán để trống cho người dùng tự chọn.
            payMethod: null,
            cashAmount: 0,
            docs: samplePackDetail.docs.map((d, i) => ({ ...d, payNote: i === 0 ? { cash: true, amount: 850_000 } : { cash: false, amount: 0 } })),
            images: [...toPackForm(samplePackDetail).images, { key: 'up', uri: 'https://example.com/uploads/bao-don/mau-4.jpg', url: null, state: 'uploading' as const, name: 'Ảnh', type: 'image/jpeg', size: null }],
          }
        : { ...newPackForm('loading', 1, samplePackDetail.docs.slice(0, 1)) };
    const form = packForm?.key === man ? packForm.form : seed;
    const patch = (p: Partial<PackForm>) => setPackForm({ key: man, form: { ...form, ...p } });
    return (
      <PackingFormView
        form={form}
        perms={packPermsAll}
        editing={false}
        branches={sampleBranches}
        staff={[{ id: 3, name: 'Trần Văn Nam' }, { id: 4, name: 'Nguyễn Thị Lan' }]}
        onChange={patch}
        onDocMode={(docMode) => patch({ docMode, docs: [] })}
        onBranch={(branchId) => patch({ branchId })}
        onPickDocs={noop}
        onScan={noop}
        onRemoveDoc={(id) => patch({ docs: form.docs.filter((d) => d.id !== id) })}
        onAddPhotos={noop}
        onAddExpense={noop}
        onSave={noop}
      />
    );
  }
  if (man === 'phieu-kho')
    return (
      <KhoHomeView
        types={['chi-khac', 'tien-mat', 'xang-dau', 'cham-soc-xe']}
        recent={KHO_RECENT_SAMPLE}
        onCreate={(t) => router.setParams({ man: `pk-${t}` })}
      />
    );
  if (man?.startsWith('pk-')) {
    const key = man;
    const type = key.slice(3) as KhoType;
    const form = khoForm && khoForm.key === key ? khoForm.form : sampleKhoForm(type);
    return (
      <KhoFormView
        form={form}
        branches={[
          { id: 6, name: 'Kho mẫu Hà Nội' },
          { id: 1, name: 'Kho mẫu Sài Gòn' },
        ]}
        staff={[
          { id: 3, name: 'Trần Văn Nam' },
          { id: 4, name: 'Nguyễn Thị Lan' },
        ]}
        vehicles={[
          { id: 1, label: 'Xe tải mẫu 29C-123.45', driverId: 3, driverName: 'Trần Văn Nam' },
          { id: 2, label: 'Xe máy mẫu 29B1-678.90', driverId: null, driverName: null },
        ]}
        onChange={(p) => setKhoForm({ key, form: { ...form, ...p } })}
        onPickCustomers={noop}
        onAddFiles={noop}
        onRetryFile={noop}
        onRemoveFile={(a) => setKhoForm({ key, form: { ...form, files: form.files.filter((x) => x.key !== a.key) } })}
        onSave={noop}
      />
    );
  }
  if (man === 'chi-nhanh')
    return <BranchPickerView branches={sampleBranches} branchId={1} switching={null} onPick={noop} />;

  return (
    <Page header={<TitleHeader title="Xem trước giao diện" />}>
      <View style={{ gap: 10 }}>
        {SCREENS.map((s) => (
          <ActionCard
            key={s.key}
            icon="layout-grid"
            color="teal"
            title={s.title}
            subtitle="Dữ liệu mẫu"
            onPress={() => router.setParams({ man: s.key })}
          />
        ))}
      </View>
    </Page>
  );
}
