import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/core/http';
import { Banner, Button, C, Divider, PressableScale, radius, Select, SheetHeader, Txt, type SelectOption } from '@/ui';
import { ensureBtPermission, listPairedDevices, type AndroidPrinter, type PairedDevice, type ThermalPaper } from './print';

const PAPER_OPTIONS: SelectOption<ThermalPaper>[] = [
  { value: 'K58', label: 'Khổ 58 mm', sub: 'Thường là máy in nhỏ, cầm tay' },
  { value: 'K80', label: 'Khổ 80 mm', sub: 'Thường là máy in để bàn' },
];

type Phase =
  | { s: 'loading' }
  | { s: 'error'; title: string; message: string; blocked?: boolean }
  | { s: 'ready'; devices: PairedDevice[] };

/** Xin quyền rồi đọc máy đã ghép đôi. */
async function readDevices(): Promise<Phase> {
  const perm = await ensureBtPermission();
  if (perm !== 'granted') {
    return {
      s: 'error',
      title: 'Chưa được phép dùng Bluetooth',
      message:
        perm === 'blocked'
          ? 'Mở Cài đặt › Quyền › Thiết bị lân cận và cho phép để app tìm máy in đã ghép đôi.'
          : 'Cần cho phép kết nối thiết bị lân cận để app tìm máy in đã ghép đôi.',
      blocked: perm === 'blocked',
    };
  }
  try {
    return { s: 'ready', devices: await listPairedDevices() };
  } catch (e) {
    return { s: 'error', title: 'Không đọc được Bluetooth', message: errorMessage(e) };
  }
}

function PrinterSheetBody({
  current,
  forPrint,
  onClose,
  onPick,
}: {
  current: AndroidPrinter | null;
  forPrint: boolean;
  onClose: () => void;
  onPick: (p: AndroidPrinter) => void;
}) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>({ s: 'loading' });
  const [address, setAddress] = useState<string | null>(current?.type === 'bt' ? current.address : null);
  // Máy in mới phải tự chọn khổ: chọn nhầm khổ thì phiếu bị cắt hoặc lệch.
  const [paper, setPaper] = useState<ThermalPaper | null>(current?.type === 'bt' ? current.paper : null);
  // Chỉ tải lại khi quay về từ Cài đặt (hộp xin quyền cũng làm app tạm nền, không được tải lại vì thế).
  const away = useRef(false);

  const show = useCallback((next: Phase) => {
    setPhase(next);
    if (next.s === 'ready') {
      // Giữ máy in đang chọn nếu còn ghép đôi; chưa chọn thì lấy máy tự báo là máy in.
      setAddress((a) => (a && next.devices.some((d) => d.address === a) ? a : (next.devices.find((d) => d.printer)?.address ?? null)));
    }
  }, []);

  const load = useCallback(() => {
    setPhase({ s: 'loading' });
    void readDevices().then(show);
  }, [show]);

  useEffect(() => {
    void readDevices().then(show);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && away.current) {
        away.current = false;
        load();
      }
    });
    return () => sub.remove();
  }, [show, load]);

  const openBluetoothSettings = () => {
    away.current = true;
    Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS').catch(() => Linking.openSettings());
  };
  const openAppSettings = () => {
    away.current = true;
    void Linking.openSettings();
  };

  const devices = phase.s === 'ready' ? phase.devices : [];
  const picked = devices.find((d) => d.address === address) ?? null;
  const deviceOptions: SelectOption<string>[] = devices.map((d) => ({
    value: d.address,
    label: d.name,
    sub: d.printer ? 'Máy in' : d.address,
    icon: d.printer ? { name: 'printer', color: C.brand } : undefined,
  }));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SheetHeader title="Chọn máy in" onCancel={onClose} />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <Txt variant="body" color={C.muted}>
          App in thẳng ra máy in nhiệt qua Bluetooth, không cần app của hãng máy in. Lần sau bấm In ngay là in luôn; muốn đổi máy
          in hay khổ giấy thì bấm vào tên máy in phía trên nút In ngay.
        </Txt>

        {phase.s === 'loading' ? (
          <ActivityIndicator color={C.brand} style={{ marginVertical: 24 }} />
        ) : phase.s === 'error' ? (
          <>
            <Banner tone="warning" title={phase.title} message={phase.message} />
            <Button
              title={phase.blocked ? 'Mở Cài đặt' : 'Thử lại'}
              icon={phase.blocked ? undefined : 'refresh-cw'}
              variant="outline"
              size="medium"
              onPress={phase.blocked ? openAppSettings : load}
            />
          </>
        ) : devices.length === 0 ? (
          <>
            <Banner
              tone="info"
              title="Chưa có máy nào ghép đôi"
              message="Bật máy in, vào Cài đặt › Bluetooth ghép đôi với máy in rồi quay lại đây."
            />
            <Button title="Mở cài đặt Bluetooth" variant="outline" size="medium" onPress={openBluetoothSettings} />
          </>
        ) : (
          <>
            <View style={styles.card}>
              <Select label="Máy in" options={deviceOptions} value={address} onChange={setAddress} placeholder="Chọn máy in" />
              <Divider />
              <Select
                label="Khổ giấy"
                options={PAPER_OPTIONS}
                value={paper}
                onChange={(v) => v && setPaper(v)}
                placeholder="Chọn khổ giấy"
              />
            </View>
            <Txt variant="caption" color={C.muted}>
              Khổ giấy là bề ngang cuộn giấy trong máy in: thường 58 mm với máy in nhỏ cầm tay, 80 mm với máy in để bàn. Chọn sai
              khổ thì phiếu bị cắt mất một bên hoặc lệch.
            </Txt>
            <Button
              title={!picked ? 'Chọn máy in' : !paper ? 'Chọn khổ giấy' : forPrint ? 'Lưu và in' : 'Lưu máy in'}
              icon="printer"
              disabled={!picked || !paper}
              onPress={() => picked && paper && onPick({ type: 'bt', name: picked.name, address: picked.address, paper })}
            />
            <PressableScale onPress={openBluetoothSettings} accessibilityRole="link" scaleTo={0.97} style={styles.link}>
              <Txt variant="label" weight="semibold" color={C.brand} align="center">
                Không thấy máy in? Mở cài đặt Bluetooth
              </Txt>
            </PressableScale>
          </>
        )}

        <View style={styles.other}>
          <Button
            title="Dùng hộp thoại in của Android"
            variant="ghost"
            size="medium"
            onPress={() => onPick({ type: 'system' })}
          />
          <Txt variant="caption" color={C.muted} align="center">
            Cho máy in Wi-Fi hoặc lưu file PDF.
          </Txt>
        </View>
      </ScrollView>
    </View>
  );
}

/** Android: chọn máy in nhiệt Bluetooth đã ghép đôi (kèm khổ giấy) hoặc hộp thoại in của Android. */
export function PrinterSheet({
  visible,
  current,
  forPrint,
  onClose,
  onPick,
}: {
  visible: boolean;
  current: AndroidPrinter | null;
  /** Mở từ nút In ngay: chọn xong in luôn. */
  forPrint: boolean;
  onClose: () => void;
  onPick: (p: AndroidPrinter) => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {visible ? <PrinterSheetBody current={current} forPrint={forPrint} onClose={onClose} onPick={onPick} /> : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12 },
  card: {
    backgroundColor: C.card,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    paddingHorizontal: 14,
  },
  link: { paddingVertical: 6 },
  other: { marginTop: 12, gap: 4 },
});
