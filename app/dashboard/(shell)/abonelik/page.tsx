import Link from "next/link";
import TransferPanel from "@/components/restaurant/TransferPanel";
import "@/components/restaurant/restaurant.css";

export default function Subscription() {
  return <section className="pub-library">
    <div className="pub-bar">
      <h1>Abonelik<span>.</span></h1>
      <Link className="pub-btn" href="/dashboard/settings">Hesap ayarları</Link>
      <Link className="pub-btn ink" href="/pricing">Planları karşılaştır</Link>
    </div>
    <p className="pub-intro">QR Publish hesabının aylık Starter ödemelerini buradan takip edebilirsin.</p>
    <div className="cafe-admin transfer-wrap"><TransferPanel /></div>
  </section>;
}
