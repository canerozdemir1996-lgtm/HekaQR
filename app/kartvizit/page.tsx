import { Frame } from "@/components/landing/Frame";
import CardStudio from "@/components/dashboard/CardStudio";

export const metadata = {
  title: "Dijital kartvizit ve rehber QR kodu oluştur",
  description: "İletişim bilgilerinle ücretsiz rehber QR kodu indir veya hesabında güncellenebilir bir kartvizit yayınla.",
  alternates: { canonical: "/kartvizit" },
};

export default function Page() {
  return <Frame active="card"><CardStudio guest /></Frame>;
}
