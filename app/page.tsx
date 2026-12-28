import HomePageClient from "@/components/landing/HomePageClient";
import { JsonLd } from "@/components/JsonLd";
import {
  buildOrganizationSchema,
  buildPageMetadata,
  buildSoftwareApplicationSchema,
  buildWebSiteSchema,
} from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "QR Kod Oluşturucu ve QR Menü",
  description:
    "Bağlantı, metin ve Wi-Fi için ücretsiz QR kod oluşturun. Restoran menünüzü QR kodu değiştirmeden güncelleyin.",
  path: "/",
  alternateLanguages: {
    "tr-TR": "/",
    "en-US": "/en",
    "x-default": "/",
  },
});

export default function HomePage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            buildOrganizationSchema(),
            buildWebSiteSchema(),
            buildSoftwareApplicationSchema({
              description:
                "Statik ve dinamik QR kodlar ile restoran menüleri oluşturun.",
              offers: { "@type": "Offer", price: "0", priceCurrency: "TRY" },
            }),
          ],
        }}
      />
      <HomePageClient />
    </>
  );
}
