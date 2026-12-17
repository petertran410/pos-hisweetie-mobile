import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import { createElement, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { WebView } from 'react-native-webview';
import { errorMessage } from '@/core/http';
import { useSession } from '@/core/session';
import {
  Button,
  C,
  EmptyState,
  ErrorState,
  Icon,
  PressableScale,
  radius,
  Select,
  SheetHeader,
  toast,
  toneColors,
  Txt,
  type IconName,
  type SelectOption,
} from '@/ui';
import {
  btPrintSupported,
  choosePrinter,
  listTemplates,
  loadAndroidPrinter,
  loadPrinter,
  loadTemplateChoice,
  makePrintPdf,
  pageCssWidth,
  paperLabel,
  pickTemplate,
  printBt,
  printDocument,
  printToPrinter,
  renameTemp,
  renderTemplate,
  rollHeightMm,
  saveAndroidPrinter,
  saveTemplateChoice,
  templatePaper,
  THERMAL_WIDTH_MM,
  type AndroidPrinter,
  type BtTarget,
  type PrintKind,
  type RenderedPrint,
  type SavedPrinter,
  type ThermalPaper,
} from './print';
import { shrinksOnPrinter } from './paper';
import { PrinterSheet } from './PrinterSheet';
import { useDocDetail } from '../orders/api';
import { ownsDoc } from '../orders/model';
import { canPrintDoc } from './perms';
import { previewWebViewProps } from './preview';

const TITLE: Record<PrintKind, string> = { invoice: 'Hóa đơn', order: 'Phiếu đặt hàng' };

/** Hỏi gửi dạng ảnh hay PDF (bảng chọn của iOS). */
function askSendFormat(onPick: (format: 'image' | 'pdf') => void) {
  const options = ['Gửi ảnh', 'Gửi file PDF', 'Hủy'];
  const message = 'Ảnh hiện thẳng trong khung chat; PDF giữ đúng khổ giấy để in lại.';
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Gửi phiếu', message, options, cancelButtonIndex: 2 },
      (i) => {
        if (i === 0) onPick('image');
        if (i === 1) onPick('pdf');
      },
    );
    return;
  }
  Alert.alert('Gửi phiếu', message, [
    { text: options[0], onPress: () => onPick('image') },
    { text: options[1], onPress: () => onPick('pdf') },
    { text: options[2], style: 'cancel' },
  ]);
}

export function PrintPreviewView({
  title,
  html,
  pageWidth,
  loading,
  error,
  onRetry,
  printing,
  sending,
  onPrint,
  onChangePrinter,
  canChangePrinter = Platform.OS === 'ios',
  settings,
  onSendPdf,
  onSendImage,
  onDocHeight,
}: {
  title: string;
  /** Trang HTML bản màn hình (`printDocument(r, { screen: true })`). */
  html?: string | null;
  /** Bề ngang tờ giấy theo px CSS. */
  pageWidth: number;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  printing?: boolean;
  sending?: boolean;
  onPrint: () => void;
  /** Giữ lâu nút "In ngay": chọn máy in khác. */
  onChangePrinter: () => void;
  /** Có cho giữ lâu để đổi máy in (iOS: AirPrint; Android: máy in Bluetooth). */
  canChangePrinter?: boolean;
  /** Dòng chọn máy in / mẫu in phía trên 2 nút. */
  settings?: ReactNode;
  onSendPdf: () => void;
  onSendImage: (imageUri: string) => void;
  /** Chiều cao trang xem trước (px CSS, gồm lề): để đặt chiều dài trang giấy cuộn khi in. */
  onDocHeight?: (height: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const shotRef = useRef<ComponentRef<typeof View>>(null);
  const webRef = useRef<ComponentRef<typeof WebView>>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [docHeight, setDocHeight] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [previewError, setPreviewError] = useState<Error | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const fitted = useRef<(() => void) | null>(null);
  const source = useMemo(() => ({ html: html ?? '' }), [html]);

  // Tờ phiếu thu nhỏ vừa bề ngang màn hình; khung cao vừa khít nội dung.
  const scale = area.width && pageWidth ? area.width / pageWidth : 1;
  const contentHeight = docHeight * scale;
  const boxHeight = docHeight ? Math.min(area.height, contentHeight) : area.height;
  const ready = !loading && !error && !previewError && !!html;

  const captureImage = async (): Promise<string | null> => {
    if (Platform.OS === 'web' || !shotRef.current || !webRef.current) {
      toast.info('Bản xem thử trên trình duyệt không chụp được ảnh');
      return null;
    }
    // Trang tự đo lại và thu cả tờ phiếu vừa khung, báo "fitted" rồi mới chụp.
    await new Promise<void>((resolve) => {
      fitted.current = resolve;
      webRef.current?.injectJavaScript('window.__hsFit && window.__hsFit(); true;');
      setTimeout(resolve, 1000);
    });
    fitted.current = null;
    try {
      return await captureRef(shotRef, { format: 'png', result: 'tmpfile' });
    } finally {
      webRef.current?.injectJavaScript('window.__hsUnfit && window.__hsUnfit(); true;');
    }
  };

  const send = () =>
    askSendFormat(async (format) => {
      if (format === 'pdf') return onSendPdf();
      setCapturing(true);
      try {
        const uri = await captureImage();
        if (uri) onSendImage(uri);
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        setCapturing(false);
      }
    });

  return (
    <View style={{ flex: 1, backgroundColor: '#E9EEF2' }}>
      <SheetHeader title={title} cancelLabel="Đóng" />
      <View
        style={styles.paperWrap}
        onLayout={(e) => setArea({ width: e.nativeEvent.layout.width - 32, height: e.nativeEvent.layout.height - 32 })}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={C.brand} />
            <Txt variant="label" color={C.muted}>
              Đang tạo phiếu…
            </Txt>
          </View>
        ) : error || previewError ? (
          <ErrorState
            error={error ?? previewError}
            onRetry={error ? onRetry : () => {
              setPreviewError(null);
              setPreviewAttempt((attempt) => attempt + 1);
            }}
          />
        ) : html && area.width > 0 ? (
          <View style={[styles.paper, Platform.OS === 'android' ? { flex: 1 } : { height: boxHeight }]}>
            <View ref={shotRef} collapsable={false} style={styles.shot}>
              {Platform.OS === 'web' ? (
                createElement('iframe', {
                  srcDoc: html,
                  title: 'Bản xem trước phiếu',
                  sandbox: '',
                  style: { width: '100%', height: '100%', border: 0, background: '#fff' },
                })
              ) : (
                <WebView
                  key={previewAttempt}
                  {...previewWebViewProps(Platform.OS)}
                  ref={webRef}
                  source={source}
                  onError={() => setPreviewError(new Error('Không tải được bản xem trước phiếu. Vui lòng thử lại.'))}
                  onRenderProcessGone={() =>
                    setPreviewError(new Error('Trình xem phiếu đã dừng. Vui lòng thử lại.'))
                  }
                  onMessage={(e) => {
                    try {
                      const msg = JSON.parse(e.nativeEvent.data) as { type?: string; height?: number };
                      if (msg.type === 'fitted') fitted.current?.();
                      else if (typeof msg.height === 'number' && Number.isFinite(msg.height) && msg.height > 0) {
                        onDocHeight?.(msg.height);
                        if (Platform.OS !== 'android') setDocHeight(msg.height);
                      }
                    } catch {
                      // bỏ qua tin nhắn lạ
                    }
                  }}
                  style={{ flex: 1, backgroundColor: C.white }}
                />
              )}
            </View>
          </View>
        ) : null}
      </View>

      <View style={[styles.panel, { paddingBottom: insets.bottom + 12 }]}>
        {settings}
        <View style={styles.actions}>
          <Button
            title="Gửi"
            icon="share-2"
            variant="outline"
            onPress={send}
            loading={sending || capturing}
            disabled={!ready}
            style={{ flex: 1 }}
          />
          <Button
            title="In ngay"
            icon="printer"
            onPress={onPrint}
            onLongPress={canChangePrinter ? onChangePrinter : undefined}
            accessibilityHint={canChangePrinter ? 'Giữ lâu để đổi máy in' : undefined}
            loading={printing}
            disabled={!ready}
            style={{ flex: 1.3 }}
          />
        </View>
      </View>
    </View>
  );
}

/** Nút gọn trên 2 nút in: hiện lựa chọn đang dùng (máy in, mẫu in), bấm để đổi. */
function SettingChip({ icon, label, text, onPress }: { icon: IconName; label: string; text: string; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${text}. Bấm để đổi`}
      scaleTo={0.97}
      style={styles.chip}>
      <Icon name={icon} size={16} color={C.brand} />
      <Txt variant="label" weight="semibold" color={C.brand} numberOfLines={1} style={{ flexShrink: 1 }}>
        {text}
      </Txt>
      <Icon name="chevron-down" size={14} color={C.brand} />
    </PressableScale>
  );
}

/** Xem trước phiếu rồi in thẳng tới máy in đã chọn, hoặc gửi ảnh / PDF (Zalo, AirDrop...). */
export default function PrintPreviewScreen() {
  const params = useLocalSearchParams<{ kind: string; id: string; code?: string }>();
  const kind: PrintKind = params.kind === 'invoice' ? 'invoice' : 'order';
  const id = Number(params.id);
  const code = params.code || `${kind}-${id}`;
  // Mở thẳng bằng link cũng phải có quyền in (không chỉ ẩn nút In).
  const user = useSession((s) => s.user);
  const canPrint = canPrintDoc(user, kind);
  // Tài khoản chỉ xem dữ liệu của mình: kiểm người tạo trước khi dựng phiếu in.
  const ownOnly = user?.canViewOtherStaffData === false;
  const owner = useDocDetail(kind, id, canPrint && ownOnly);
  const notOwner = ownOnly && !!owner.data && !ownsDoc(user, owner.data.createdBy);
  const allowed = canPrint && (!ownOnly || (!!owner.data && !notOwner));
  const [printer, setPrinter] = useState<SavedPrinter | null>(null);
  // Android: máy in Bluetooth hoặc hộp thoại in đã chọn (bản build chưa có module in Bluetooth thì luôn dùng hộp thoại).
  const btSupported = btPrintSupported();
  const [androidPrinter, setAndroidPrinter] = useState<AndroidPrinter | null>(null);
  const [printerLoaded, setPrinterLoaded] = useState(!btSupported);
  /** Sheet chọn máy in Android: mở từ "In ngay" (chọn xong in luôn) hay giữ lâu để đổi. */
  const [sheet, setSheet] = useState<'print' | 'change' | null>(null);
  const [printing, setPrinting] = useState(false);
  const [sending, setSending] = useState(false);
  /** Mẫu người dùng chọn (nhớ theo loại phiếu); null = tự chọn. */
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [choiceLoaded, setChoiceLoaded] = useState(false);
  const pdfRef = useRef<{ key: RenderedPrint; host?: ThermalPaper; rollHeight?: number; uri: Promise<string> } | null>(null);
  /** Chiều cao bản xem của phiếu đang xem (px CSS) → chiều dài trang giấy cuộn. */
  const docHeightRef = useRef<{ rendered: RenderedPrint; px: number } | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    void loadPrinter().then(setPrinter);
    void loadTemplateChoice(kind).then((t) => {
      setTemplateId(t);
      setChoiceLoaded(true);
    });
    if (btSupported) {
      void loadAndroidPrinter().then((p) => {
        setAndroidPrinter(p);
        setPrinterLoaded(true);
      });
    }
  }, [btSupported, kind]);

  /** Các mẫu đang bật của loại phiếu (web: Cài đặt › In ấn). */
  const templatesQuery = {
    queryKey: ['print-templates', kind] as const,
    queryFn: () => listTemplates(kind),
    staleTime: 60_000,
  };
  const templates = useQuery({ ...templatesQuery, enabled: allowed, retry: false });

  /** Máy in nhiệt đã chọn: chưa chọn mẫu thì tự lấy mẫu cùng khổ cuộn giấy. Khổ in luôn theo mẫu. */
  const thermal = androidPrinter?.type === 'bt' ? androidPrinter.paper : undefined;
  const previewQuery = (paper: ThermalPaper | undefined) => ({
    queryKey: ['print-preview', kind, id, templateId ?? 'auto', paper ?? 'template'] as const,
    queryFn: async () => {
      const list = await queryClient.fetchQuery(templatesQuery);
      const rendered = await renderTemplate(pickTemplate(list, { templateId, thermal: paper }), id);
      return { rendered, html: printDocument(rendered, { screen: true }) };
    },
    gcTime: 0,
    retry: false as const,
  });
  const doc = useQuery({
    ...previewQuery(thermal),
    enabled: allowed && printerLoaded && choiceLoaded && Number.isFinite(id) && id > 0,
  });

  /**
   * PDF đúng khổ của mẫu, chỉ dựng khi cần (in hoặc gửi PDF), dùng lại cho các lần
   * sau. `host`: in ra máy in nhiệt khổ đó (mẫu hẹp hơn thì đặt giữa cuộn giấy).
   */
  const pdfOf = (rendered: RenderedPrint, host?: ThermalPaper): Promise<string> => {
    const measured = docHeightRef.current?.rendered === rendered ? docHeightRef.current.px : 0;
    const rollHeight = rollHeightMm(measured);
    const cached = pdfRef.current;
    if (cached?.key === rendered && cached.host === host && cached.rollHeight === rollHeight) return cached.uri;
    const uri = makePrintPdf(rendered, code, { hostWidth: host ? THERMAL_WIDTH_MM[host] : undefined, rollHeight });
    pdfRef.current = { key: rendered, host, rollHeight, uri };
    return uri;
  };
  const getPdf = (): Promise<string> | null => (doc.data ? pdfOf(doc.data.rendered) : null);
  /** Nội dung in theo khổ (vừa đổi máy in thì bản xem trước có thể chưa dựng lại xong). */
  const renderedFor = async (paper: ThermalPaper | undefined) =>
    (await queryClient.fetchQuery({ ...previewQuery(paper), staleTime: Infinity })).rendered;

  const pick = async () => {
    const p = await choosePrinter();
    if (p) setPrinter(p);
    return p;
  };

  /** Android: hộp thoại in của hệ thống (máy in Wi-Fi, lưu PDF). */
  const printSystem = async () => {
    setPrinting(true);
    try {
      await printToPrinter(await pdfOf(await renderedFor(undefined)));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPrinting(false);
    }
  };

  /** Android: in thẳng ra máy in nhiệt Bluetooth; lỗi thì hỏi chọn máy in khác. */
  const printViaBt = async (target: BtTarget) => {
    setPrinting(true);
    try {
      await printBt(target, await pdfOf(await renderedFor(target.paper), target.paper));
      toast.success(`Đã in tới ${target.name}`);
    } catch (e) {
      Alert.alert('Không in được', errorMessage(e), [
        { text: 'Đóng', style: 'cancel' },
        { text: 'Chọn máy in khác', onPress: () => setSheet('print') },
      ]);
    } finally {
      setPrinting(false);
    }
  };

  const onPickAndroidPrinter = (p: AndroidPrinter) => {
    const thenPrint = sheet === 'print';
    setSheet(null);
    setAndroidPrinter(p);
    void saveAndroidPrinter(p);
    if (thenPrint) void (p.type === 'bt' ? printViaBt(p) : printSystem());
    else toast.success(p.type === 'bt' ? `Đã chọn máy in ${p.name}` : 'Đã chọn hộp thoại in của Android');
  };

  /** In tới máy in đã nhớ (chưa có thì chọn); lỗi thì hỏi chọn máy in khác. */
  const print = async (current: SavedPrinter | null) => {
    if (Platform.OS !== 'ios') {
      if (btSupported && !androidPrinter) setSheet('print');
      else if (androidPrinter?.type === 'bt') await printViaBt(androidPrinter);
      else await printSystem();
      return;
    }
    const target = current ?? (await pick());
    if (!target) return;
    setPrinting(true);
    try {
      const pdf = await getPdf();
      if (!pdf) return;
      await printToPrinter(pdf, target);
      toast.success(`Đã gửi lệnh in tới ${target.name}`);
    } catch {
      Alert.alert(
        'Không in được',
        `Không gửi được tới “${target.name}”. Kiểm tra máy in đã bật và cùng Wi-Fi với iPhone.`,
        [
          { text: 'Đóng', style: 'cancel' },
          {
            text: 'Chọn máy in khác',
            onPress: async () => {
              const other = await pick();
              if (other) void print(other);
            },
          },
        ],
      );
    } finally {
      setPrinting(false);
    }
  };

  const share = async (uri: string, mimeType: string, UTI: string) => {
    if (!(await Sharing.isAvailableAsync())) throw new Error('Máy này không hỗ trợ chia sẻ file');
    await Sharing.shareAsync(uri, { mimeType, UTI, dialogTitle: code });
  };

  if (!canPrint || notOwner) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <SheetHeader title={TITLE[kind]} cancelLabel="Đóng" />
        <EmptyState
          icon="lock"
          color="slate"
          title="Chưa có quyền in phiếu"
          message={notOwner ? 'Tài khoản chỉ được in chứng từ do mình tạo.' : 'Cần quyền in chứng từ và xem mẫu in. Liên hệ quản lý để được cấp quyền.'}
        />
      </View>
    );
  }
  if (!allowed) {
    // Đang kiểm người tạo (hoặc lỗi khi kiểm).
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <SheetHeader title={TITLE[kind]} cancelLabel="Đóng" />
        {owner.isError ? <ErrorState error={owner.error} onRetry={() => void owner.refetch()} /> : <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} />}
      </View>
    );
  }

  const changePrinter = async () => {
    if (Platform.OS !== 'ios') {
      setSheet('change');
      return;
    }
    const p = await pick();
    if (p) toast.success(`Đã chọn máy in ${p.name}`);
  };

  const templateOptions: SelectOption<number>[] = (templates.data ?? []).map((t) => ({
    value: t.id,
    label: t.name || `Mẫu ${t.id}`,
    sub: [paperLabel(templatePaper(t)), t.isDefault ? 'Mặc định' : null].filter(Boolean).join(' · '),
  }));
  const shownTemplateId = doc.data?.rendered.templateId ?? templateId;
  const showPrinter = Platform.OS === 'ios' || btSupported;
  const printerText =
    Platform.OS === 'ios'
      ? (printer?.name ?? 'Chọn máy in')
      : androidPrinter?.type === 'bt'
        ? `${androidPrinter.name} · ${androidPrinter.paper === 'K58' ? '58' : '80'} mm`
        : androidPrinter?.type === 'system'
          ? 'Hộp thoại in Android'
          : 'Chọn máy in';
  // Mẫu rộng hơn cuộn giấy của máy in nhiệt (vd A5 trên máy 58 mm): máy vẫn in đúng
  // bố cục của mẫu nhưng thu nhỏ cả tờ cho vừa giấy → báo để chọn mẫu giấy cuộn.
  const rendered = doc.data?.rendered;
  const btWidth = androidPrinter?.type === 'bt' ? (androidPrinter.paper === 'K58' ? 58 : 80) : 0;
  const shrinkNote =
    androidPrinter?.type === 'bt' && rendered && shrinksOnPrinter(rendered.paperSize, rendered.landscape, THERMAL_WIDTH_MM[androidPrinter.paper])
      ? `Mẫu này rộng hơn giấy của máy in (${btWidth} mm) nên sẽ in thu nhỏ. Chọn mẫu giấy cuộn ${btWidth} mm để in rõ.`
      : null;
  const settings =
    showPrinter || templateOptions.length > 1 ? (
      <View style={styles.settingsBox}>
        <View style={styles.settings}>
          {showPrinter ? <SettingChip icon="printer" label="Máy in" text={printerText} onPress={() => void changePrinter()} /> : null}
          {templateOptions.length > 1 ? (
            <Select
              label="Mẫu in"
              options={templateOptions}
              value={shownTemplateId}
              onChange={(v) => {
                if (v === null) return;
                setTemplateId(v);
                void saveTemplateChoice(kind, v);
              }}
              trigger={({ text, open }) => <SettingChip icon="file-text" label="Mẫu in" text={text} onPress={open} />}
            />
          ) : null}
        </View>
        {shrinkNote ? (
          <Txt variant="caption" color={toneColors.warning.fg}>
            {shrinkNote}
          </Txt>
        ) : null}
      </View>
    ) : null;

  return (
    <>
      <PrintPreviewView
        key={doc.dataUpdatedAt}
        title={TITLE[kind]}
        html={doc.data?.html}
        pageWidth={doc.data ? pageCssWidth(doc.data.rendered.paperSize, doc.data.rendered.landscape) : 559}
        onDocHeight={(px) => {
          if (doc.data) docHeightRef.current = { rendered: doc.data.rendered, px };
        }}
        loading={doc.isLoading}
        error={doc.isError ? doc.error : undefined}
        onRetry={() => void doc.refetch()}
        printing={printing}
        sending={sending}
        onChangePrinter={() => void changePrinter()}
        canChangePrinter={showPrinter}
        settings={settings}
        onPrint={() => void print(printer)}
        onSendPdf={async () => {
          setSending(true);
          try {
            const pdf = await getPdf();
            if (pdf) await share(pdf, 'application/pdf', 'com.adobe.pdf');
          } catch (e) {
            toast.error(errorMessage(e));
          } finally {
            setSending(false);
          }
        }}
        onSendImage={async (imageUri) => {
          setSending(true);
          try {
            await share(await renameTemp(imageUri, code, 'png'), 'image/png', 'public.png');
          } catch (e) {
            toast.error(errorMessage(e));
          } finally {
            setSending(false);
          }
        }}
      />
      {btSupported ? (
        <PrinterSheet
          visible={sheet !== null}
          current={androidPrinter}
          forPrint={sheet === 'print'}
          onClose={() => setSheet(null)}
          onPick={onPickAndroidPrinter}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  paperWrap: { flex: 1, padding: 16, alignItems: 'stretch' },
  paper: {
    borderRadius: 10,
    backgroundColor: C.white,
    shadowColor: '#0F3A42',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  shot: { flex: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: C.white },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  panel: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    backgroundColor: C.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  actions: { flexDirection: 'row', gap: 10 },
  settingsBox: { gap: 8 },
  settings: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: C.brandSoft,
  },
});
