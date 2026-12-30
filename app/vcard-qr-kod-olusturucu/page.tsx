import { getSeoLandingMetadata } from "@/components/seo/SeoLandingRoute";
import CardPage from "@/app/kartvizit/page";

export const metadata = getSeoLandingMetadata("vcard-qr-kod-olusturucu");

export default function VcardQrKodOlusturucuPage() {
  return <CardPage />;
}
