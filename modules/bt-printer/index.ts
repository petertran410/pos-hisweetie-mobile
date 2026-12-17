import { requireOptionalNativeModule } from 'expo';

export interface PairedDevice {
  name: string;
  address: string;
  /** Thiết bị tự báo là máy in (nhiều máy in rẻ không báo nên vẫn liệt kê mọi máy). */
  printer: boolean;
}

interface BtPrinterNative {
  /** Máy đã ghép đôi trong Cài đặt › Bluetooth. */
  pairedDevices(): Promise<PairedDevice[]>;
  /** In file PDF ra máy in nhiệt (ESC/POS) qua Bluetooth, ảnh rộng `widthDots` điểm. */
  printPdf(address: string, pdfUri: string, widthDots: number): Promise<void>;
}

/** null trên iOS / web, Expo Go hoặc bản build cũ chưa có module: dùng hộp thoại in của hệ thống. */
export const BtPrinter = requireOptionalNativeModule<BtPrinterNative>('BtPrinter');

export { btErrorMessage } from './errors';
