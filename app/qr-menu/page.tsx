import { Frame } from "@/components/landing/Frame";
import QrEditor from "@/components/dashboard/QrEditor";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "QR Menü Oluştur",
  path: "/qr-menu",
  description: "Menünü kategorilere ayır, fiyatları gir ve baskıdan sonra da güncelle.",
});

export default function MenuBuilderPage() {
  return (
    <Frame active="menu">
      <QrEditor mode="menu" guest />
    </Frame>
  );
}
