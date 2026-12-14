import * as WebBrowser from 'expo-web-browser';
import { PRIVACY_URL } from '@/core/config';
import { Button, toast } from '@/ui';

/** Mở chính sách quyền riêng tư trong trình duyệt của app. Chưa cấu hình địa chỉ thì không hiện. */
export function PrivacyLink() {
  const url = PRIVACY_URL;
  if (!url) return null;
  return (
    <Button
      title="Chính sách quyền riêng tư"
      variant="ghost"
      size="medium"
      onPress={() => {
        WebBrowser.openBrowserAsync(url).catch(() => toast.error('Chưa mở được trang, thử lại sau'));
      }}
    />
  );
}
