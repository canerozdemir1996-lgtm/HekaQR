import HomePageClient from "@/components/landing/HomePageClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "QR code generator and QR menus",
  description: "Create free QR codes for links, text or Wi-Fi and publish your restaurant menu.",
  path: "/en", locale: "en_US", alternateLanguages: { "en-US": "/en", "tr-TR": "/", "x-default": "/" },
});

export default function Home() {
  return <HomePageClient en />;
}
