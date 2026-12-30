import Link from "next/link";
import { ArrowUpRight, ContactRound, FolderOpen, Utensils } from "lucide-react";
import { Frame } from "./Frame";
import InstantQrGenerator from "./InstantQrGenerator";

export default function HomePageClient({ en = false }: { en?: boolean }) {
  const paths = [
    { href: "/dashboard?codes=1", icon: FolderOpen, title: en ? "My codes" : "Kodlarım",
      text: en ? "Save links and organize them in folders." : "Bağlantılarını kaydet, klasörlere ayır." },
    { href: "/kartvizit", icon: ContactRound, title: en ? "Digital card" : "Dijital kartvizit",
      text: en ? "Share contact details with one scan." : "Tek taramayla rehbere eklen." },
    { href: "/qr-menu", icon: Utensils, title: en ? "Restaurant menu" : "Menü ve sipariş",
      text: en ? "Take table orders and print tickets." : "Masadan sipariş al, fiş yazdır." },
  ];
  return <Frame en={en} active="qr">
    <InstantQrGenerator en={en}/>
    <div className="pub-paths">
      {paths.map(({href,icon:Icon,title,text}) => <Link key={href} href={href}>
        <Icon size={22} strokeWidth={1.7}/>
        <span><strong>{title}</strong>{text}</span>
        <ArrowUpRight size={17} />
      </Link>)}
    </div>
  </Frame>;
}
