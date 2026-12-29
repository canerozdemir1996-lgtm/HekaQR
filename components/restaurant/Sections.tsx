"use client";
import Image from "next/image";
import { flushSync } from "react-dom";
import { useEffect, useState, memo } from "react";
import { Check, Printer, Plus } from "lucide-react";
import type { MenuData, MenuDiscount, MenuOrder } from "@/lib/menu";
import { day, money, range, report, type Shop, type Report } from "@/lib/restaurant";
import { readDemo } from "@/lib/restaurant-demo";
import { createCode, downloadCode } from "@/lib/instant-code";
import { menuPrice, priceNumber } from "@/lib/menu-pricing";
import { request } from "./request";

type Edit = { busy: boolean; update: (menu: MenuData) => Promise<void> };
export { Queue } from "./Queue";

const TableCard = memo(function TableCard({
  link,
  number,
  title,
  demo,
}: {
  link: string;
  number: number;
  title: string;
  demo: boolean;
}) {
  const src = createCode(link, "#152e27", false);
  return (
    <article className="table-card">
      <small>{title}</small>
      <h2>Masa {number}</h2>
      {src && (
        <Image
          unoptimized
          loading="eager"
          width={185}
          height={185}
          alt={"Masa " + number + " QR"}
          src={src}
        />
      )}
      <p>Menüyü görmek için okutun</p>
      <div className="cafe-actions">
        <a className="cafe-btn" target="_blank" rel="noopener noreferrer" href={link}>
          Masayı aç ↗
        </a>
        {src && !demo && (
          <button className="cafe-btn" onClick={() => downloadCode(src, "png", "masa-" + number)}>
            PNG indir
          </button>
        )}
      </div>
    </article>
  );
});
export function Tables({ shop, update, busy, demo }: Edit & { shop: Shop; demo: boolean }) {
  const menu = shop.dynamic_content;
  const [count, setCount] = useState(menu.tableCount || 10);
  const [enabled, setEnabled] = useState(menu.ordersEnabled !== false);
  const [all, setAll] = useState(false);
  return (
    <>
      <form
        className="cafe-box cafe-line"
        onSubmit={(e) => {
          e.preventDefault();
          void update({ ...menu, tableCount: count, ordersEnabled: enabled });
        }}
      >
        <label>
          Masa sayısı
          <input
            required
            type="number"
            min={1}
            max={999}
            value={count || ""}
            onChange={(e) => setCount(+e.target.value)}
          />
        </label>
        <label className="cafe-check">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Masadan
          sipariş al
        </label>
        <button className="cafe-btn dark" disabled={busy}>
          <Check size={16} /> Kaydet
        </button>
      </form>
      <div className="cafe-line cafe-print">
        <p>
          {demo
            ? "Deneme kodları aynı tarayıcıda çalışır. Gerçek baskı için işletme hesabını kullan."
            : "Her kod yalnızca üzerindeki masa için geçerli. Baskıdan önce bir kodu telefonda dene."}
        </p>
        {!demo && (
          <button
            className="cafe-btn"
            onClick={() => {
              flushSync(() => setAll(true));
              const codes = Array.from(document.querySelectorAll<HTMLImageElement>(".table-card img"));
              if (codes.length !== shop.links.length) return window.alert("Tüm kodlar oluşturulamadı.");
              void Promise.all(codes.map((c) => c.decode()))
                .then(() => window.print())
                .catch(() => window.alert("Kodlar yüklenemedi. Yeniden deneyin."));
            }}
          >
            <Printer size={17} />
            Tümünü yazdır
          </button>
        )}
      </div>
      <div className="tables-grid">
        {shop.links.slice(0, all ? undefined : 24).map((link, i) => (
          <TableCard link={link} key={link} number={i + 1} title={shop.title} demo={demo} />
        ))}
      </div>
      {!all && shop.links.length > 24 && (
        <button className="cafe-btn" onClick={() => setAll(true)}>
          Diğer masaları göster
        </button>
      )}
    </>
  );
}
export function Campaigns({ menu, update, busy }: Edit & { menu: MenuData }) {
  const list = menu.discounts || [];
  const [target, setTarget] = useState("all");
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [start, setStart] = useState(() => day(new Date()));
  const [end, setEnd] = useState("");
  const [value, setValue] = useState("");
  const [issue, setIssue] = useState("");
  const group = menu.categories.find(c => target === "all" || target === "c:" + c.id || c.items.some(p => target === "i:" + p.id));
  const example = group?.items.find(p => target.startsWith("i:") ? target === "i:" + p.id : !p.soldOut);
  const discount = priceNumber(value);
  const price = group && example && discount && (kind !== "percent" || discount <= 100)
    ? menuPrice({ ...menu, discounts: [{ id: "preview", name: "", type: kind, value, scope: "all" }] }, group, example, new Date()).price
    : null;
  function lastDay(span: number) {
    const date = Date.parse(start + "T00:00:00Z");
    return Number.isFinite(date) ? new Date(date + (span - 1) * 86400000).toISOString().slice(0, 10) : "";
  }
  function save(data: FormData) {
    const raw = String(data.get("value") || "");
    const n = priceNumber(raw),
      name = String(data.get("name") || "").trim();
    if (!n || !name || (kind === "percent" && n > 100)) {
      setIssue("Kampanya adı ve geçerli bir indirim girin. Yüzde en çok 100 olabilir.");
      return;
    }
    const offer: MenuDiscount = {
      id: crypto.randomUUID(),
      name,
      value: raw,
      type: kind,
      scope: target === "all" ? "all" : target.startsWith("c:") ? "category" : "item",
      targetIds: target === "all" ? [] : [target.slice(2)],
      startDate: start,
      endDate: String(data.get("end") || ""),
      active: true,
    };
    void update({ ...menu, discounts: [offer, ...list] });
  }
  return (
    <div className="cafe-pair">
      <form
        className="cafe-box cafe-form"
        onSubmit={(e) => {
          e.preventDefault();
          save(new FormData(e.currentTarget));
        }}
      >
        <h2>Yeni kampanya</h2>
        <label>
          Adı
          <input required name="name" maxLength={75} placeholder="Örn. Hafta sonu tatlı indirimi" />
        </label>
        <label>
          Hangi ürünlerde?
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="all">Tüm menü</option>
            {menu.categories.map((c) => (
              <optgroup key={c.id} label={c.name}>
                <option value={"c:" + c.id}>{c.name} · Tümü</option>
                {c.items.map((i) => (
                  <option key={i.id} value={"i:" + i.id}>
                    {i.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="cafe-two">
          <label>
            İndirim
            <select
              value={kind}
              onChange={(e) => { setKind(e.target.value === "percent" ? "percent" : "amount"); setValue(""); }}
            >
              <option value="percent">Yüzde (%)</option>
              <option value="amount">Tutar ({menu.currency})</option>
            </select>
          </label>
          <label>
            Değer
            <input name="value" inputMode="decimal" maxLength={10} required placeholder="10" value={value} onChange={e => setValue(e.target.value)} />
          </label>
        </div>
        <div className="cafe-presets">
          {(kind === "percent" ? ["10","15","20"] : ["10","25","50"]).map(n => (
            <button key={n} type="button" aria-pressed={value === n} onClick={() => setValue(n)}>
              {kind === "percent" ? "%" + n : n + " " + menu.currency}
            </button>
          ))}
        </div>
        {price !== null && example && <p className="cafe-price-example">
          {example.name} · <s>{money(priceNumber(example.price)!, menu.currency)}</s> → <strong>{money(price, menu.currency)}</strong>
        </p>}
        <div className="cafe-two">
          <label>
            Başlangıç
            <input type="date" value={start} required onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            Bitiş
            <input type="date" name="end" required min={start} value={end} onChange={e => setEnd(e.target.value)} />
          </label>
        </div>
        <div className="cafe-presets">
          {[1, 7, 30].map(span => (
            <button key={span} type="button" disabled={!start} aria-pressed={!!end && end === lastDay(span)}
              onClick={() => setEnd(lastDay(span))}>{span} gün</button>
          ))}
        </div>
        {issue && <p role="alert">{issue}</p>}
        <button className="cafe-btn dark" disabled={busy}>
          <Plus size={16} />
          Kampanya ekle
        </button>
      </form>
      <section className="cafe-box">
        <h2>Kampanyalarım</h2>
        <p>Çakışırsa üstteki geçerli indirim uygulanır. Bitiş günü dahildir.</p>
        {list.map((d) => {
          const today = day(new Date());
          const status =
            d.active === false
              ? "Durdu"
              : d.endDate && d.endDate < today
                ? "Bitti"
                : d.startDate && d.startDate > today
                  ? "Planlandı"
                  : "Yayında";
          return (
            <article className="offer-row" key={d.id}>
              <strong>
                {d.name} · {d.type === "percent" ? "%" + d.value : d.value + " " + menu.currency}
              </strong>
              <p>
                {status} · {d.startDate} – {d.endDate}
              </p>
              <button
                className="cafe-btn"
                disabled={busy}
                onClick={() =>
                  update({
                    ...menu,
                    discounts: list.map((o) => (o.id === d.id ? { ...o, active: o.active === false } : o)),
                  })
                }
              >
                {d.active === false ? "Etkinleştir" : "Durdur"}
              </button>
              <button
                className="cafe-btn"
                disabled={busy}
                onClick={() => {
                  if (confirm("Kampanya kaldırılsın mı?"))
                    void update({ ...menu, discounts: list.filter((o) => o.id !== d.id) });
                }}
              >
                Kaldır
              </button>
            </article>
          );
        })}
      </section>
    </div>
  );
}
function ranked(title: string, items: { name: string; count: number }[], unit: string) {
  return (
    <section className="cafe-box">
      <h2>{title}</h2>
      {!items.length && <p>Bu dönemde sipariş yok.</p>}
      {items.slice(0, 10).map((v, i) => (
        <div className="rank" key={i}>
          <span>
            {i + 1}. {v.name}
          </span>
          <strong>
            {v.count} {unit}
          </strong>
          <i style={{ width: (100 * v.count) / items[0].count + "%" }} />
        </div>
      ))}
    </section>
  );
}
function date(s: string) {
  return new Date(s + "T12:00:00+03:00").toLocaleDateString("tr-TR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/Istanbul",
  });
}
export function Reports({ shop, demo, orders }: { shop: Shop; demo: boolean; orders: MenuOrder[] }) {
  const [days, setDays] = useState(7);
  const [result, setResult] = useState<Report>();
  const [error, setError] = useState("");
  const currency = shop.dynamic_content.currency;
  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const data = demo
          ? report(orders, readDemo().scans, range(days), currency)
          : (await request("/api/v1/restaurant?id=" + shop.id + "&days=" + days)).report;
        if (active) {
          setResult(data);
          setError("");
        }
      } catch {
        if (active) setError("Rapor şu anda yüklenemiyor.");
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [days, demo, orders, currency, shop.id]);
  const r = result;
  return (
    <>
      <div className="cafe-switch">
        {[1, 7, 30].map((n) => (
          <button
            key={n}
            aria-pressed={n === days}
            onClick={() => {
              if (n !== days) {
                setResult(undefined);
                setDays(n);
              }
            }}
          >
            {n === 1 ? "Bugün" : "Son " + n + " gün"}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !r ? (
        <p>Hesaplanıyor…</p>
      ) : (
        <>
          <div className="cafe-stats">
            {[
              ["QR taraması", r.scans],
              ["Sipariş", r.count],
              ["Sipariş tutarı", money(r.amount, currency)],
              ["Tahsil edilen", money(r.paid, currency)],
            ].map(([k, v]) => (
              <div key={k} className="cafe-box">
                <span>{k}</span>
                <b>{v}</b>
              </div>
            ))}
          </div>
          <p className="report-note">
            İstanbul saati · {r.cancelled} iptal hariç. Tahsilat, bu dönemde verilen siparişlerin ödenen
            kısmıdır. {r.other > 0 && r.other + " farklı para birimli sipariş tutarlara dahil edilmedi."}
          </p>
          <div className="cafe-pair">
            {ranked("En çok sipariş veren masalar", r.tables, "sipariş")}
            {ranked("En çok sipariş edilen ürünler", r.products, "adet")}
          </div>
          <section className="cafe-box day-list">
            <h2>Günlük hareket</h2>
            <p>
              {r.scans
                ? "En çok tarama · " + date(r.peak.day) + " · " + r.peak.scans + " tarama"
                : "Henüz tarama yok."}{" "}
              Tarama sayısı tekil müşteri sayısını göstermez.
            </p>
            <div>
              <b>Gün</b>
              <b>Tarama</b>
              <b>Sipariş</b>
            </div>
            {r.days.map((d) => (
              <div key={d.day}>
                <span>{date(d.day)}</span>
                <span
                  style={{
                    background:
                      "linear-gradient(to right,#ddedc2 " +
                      (d.scans / (r.peak.scans || 1)) * 100 +
                      "%, transparent 0)",
                  }}
                >
                  {d.scans}
                </span>
                <b>{d.orders}</b>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}
