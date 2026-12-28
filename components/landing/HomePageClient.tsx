import Link from "next/link";
import { ArrowUpRight, Utensils } from "lucide-react";
import { Frame } from "./Frame";
import InstantQrGenerator from "./InstantQrGenerator";

export default function HomePageClient({ en = false }: { en?: boolean }) {
  return (
    <Frame en={en} active="qr">
      <InstantQrGenerator en={en} />
      <Link href="/qr-menu" className="pub-menu-link">
        <span className="pub-utensils">
          <Utensils size={23} />
        </span>
        <span>
          <strong>{en ? "QR menu" : "QR menü"}</strong>
          <span>
            {en
              ? "Edit dishes and prices without reprinting your QR code."
              : "Ürünleri ve fiyatları güncelle, masadaki QR kod aynı kalsın."}
          </span>
        </span>
        <span className="pub-menu-action">
          {en ? "Create menu" : "Menü oluştur"} <ArrowUpRight size={19} />
        </span>
      </Link>
    </Frame>
  );
}
