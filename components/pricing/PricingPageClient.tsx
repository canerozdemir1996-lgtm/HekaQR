"use client";

import { useState } from "react";
import Link from "next/link";
import { Frame } from "@/components/landing/Frame";
import { PLAN_LIMITS } from "@/lib/plan-limits";
import { getPlanCheckoutHref, pricingPlans, type BillingCycle } from "@/lib/pricing";

const standard = pricingPlans.filter(p => p.key !== "enterprise" && p.price);
const rows = [
  ["Dinamik QR", "max_qr"],
  ["QR menü", "max_menu_qr"],
  ["Yayındaki kartvizit", "max_vcard_pages"],
  ["Klasör", "max_folders"],
  ["Kayıtlı tarama / ay", "max_monthly_scans"],
  ["Toplu oluşturma / ay", "max_bulk_qr_per_month"],
  ["API isteği / ay", "max_api_requests_per_month"],
] as const;
const format = (n: number | null) => n === null || n === -1 ? "Sınırsız" : n === 0 ? "Yok" : n.toLocaleString("tr-TR");

export default function PricingPageClient({ available, transfer }: { available: string[]; transfer?:boolean }) {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  return (
    <Frame active="pricing">
      <section className="pub-library">
        <h1>
          Planlar<span>.</span>
        </h1>
        <p className="pub-intro">
          Bağlantı, metin, Wi-Fi ve rehber QR kodlarını üyelik olmadan ücretsiz indir.
        </p>
        <div className="pub-tabs max-w-xs">
          <button aria-pressed={cycle === "monthly"} onClick={() => setCycle("monthly")}>
            Aylık
          </button>
          <button aria-pressed={cycle === "yearly"} onClick={() => setCycle("yearly")}>
            Yıllık
          </button>
        </div>
        <div className="pub-plans">
          {pricingPlans.map((plan) => {
            if (!plan.price || plan.key === "enterprise") return null;
            const limits = PLAN_LIMITS[plan.key];
            const amount = plan.price[cycle].TRY * (cycle === "yearly" ? 12 : 1);
            const free = plan.key === "free";
            const ready = available.includes(plan.key + "_" + cycle);
            return (
              <article className="pub-group" key={plan.key}>
                <div><h2>{plan.name.tr}</h2>
                <p className="plan-use">{free ? "Kişisel kullanım ve tek işletme" : plan.key==="starter" ? "Ürün katalogları ve küçük ekipler" : "Yüksek hacim ve API bağlantısı"}</p></div>
                <p>
                  <strong>{amount.toLocaleString("tr-TR")} ₺</strong> / {cycle === "yearly" ? "yıl" : "ay"}
                </p>
                <ul>
                  <li>{limits.max_qr} dinamik QR kod</li>
                  <li>{format(limits.max_folders)} klasör</li>
                  <li>En fazla {limits.max_menu_qr} menü ve {limits.max_vcard_pages} kartvizit</li>
                  <li>Aylık {limits.max_monthly_scans.toLocaleString("tr-TR")} tarama</li>
                </ul>
                <Link
                  className="pub-btn ink"
                  href={free ? "/register" : ready ? getPlanCheckoutHref(plan.key, cycle) : "/contact"}
                >
                  {free ? "Ücretsiz başla" : ready ? "Planı seç" : "Bilgi al"}
                </Link>
                {transfer && plan.key==="starter" && cycle==="monthly" &&
                  <Link className="underline underline-offset-4" href="/dashboard/abonelik">Havale ile bir ay al</Link>}
                {!free && !ready && <small>Bu plan için kartla ödeme kapalı.</small>}
              </article>
            );
          })}
        </div>
        <div className="plan-detail">
          <h2>Planları karşılaştır</h2>
          <p>Menüler ve yayındaki kartvizitler toplam dinamik QR hakkından düşer. Örneğin Free ile bir menü, bir kartvizit ve bir dinamik bağlantı oluşturabilirsin. Statik kodlar bu kotayı kullanmaz. Aylık tarama kotası dolunca kod açılmaya devam eder, yeni taramalar rapora eklenmez.</p>
          <table aria-label="Plan limitleri">
            <thead><tr><th scope="col">Özellik</th>{standard.map(p=><th key={p.key} scope="col">{p.name.tr}</th>)}</tr></thead>
            <tbody>
              <tr><th scope="row">Statik QR</th>{standard.map(p=><td key={p.key}>Sınırsız</td>)}</tr>
              {rows.map(([label,key])=><tr key={key}>
                <th scope="row">{label}</th>
                {standard.map(p=><td key={p.key}>{format(PLAN_LIMITS[p.key][key])}</td>)}
              </tr>)}
            </tbody>
          </table>
          <h3>Her planda</h3>
          <p>Kodları klasörlere taşıyabilirsin. Toplu oluşturma kotası dosyadan yeni kod üretirken geçerlidir. Menüye ürün fotoğrafı, masa QR kodu, sipariş ekranı, kampanya, rapor ve bilgi fişi yazdırma dahildir.</p>
          <h3>Ücretli planlara da dahil olmayanlar</h3>
          <p>Yazıcı ve POS cihazı, otomatik mutfak baskısı, mali fiş, e-fatura ve müşteriden çevrimiçi ödeme alma dahil değildir. Kasadaki tahsilatı panelde kaydedebilir, cihazının yazdırma ekranından sipariş fişi alabilirsin.</p>
          <Link href="/contact" className="pub-dynamic">Özel kapasite için iletişime geç ↗</Link>
        </div>
      </section>
    </Frame>
  );
}
