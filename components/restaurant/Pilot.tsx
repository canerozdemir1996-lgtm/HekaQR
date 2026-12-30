"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellOff,
  BookOpen,
  ChartColumn,
  CircleDollarSign,
  ExternalLink,
  LogOut,
  Percent,
  QrCode,
  ReceiptText,
  RefreshCw,
  Store,
} from "lucide-react";
import type { MenuData, MenuOrder } from "@/lib/menu";
import { type Shop, day } from "@/lib/restaurant";
import { readDemo, saveDemo, demoShop, changeDemo } from "@/lib/restaurant-demo";
import { menuForGuest } from "@/lib/menu-pricing";
import MenuSheet from "@/components/MenuSheet";
import { MenuOrderWidget } from "@/app/menu/[slug]/MenuOrderWidget";
import QrEditor from "@/components/dashboard/QrEditor";
import { getSupabase, hasSupabaseBrowserEnv } from "@/lib/supabase";
import { signOutAndRedirect } from "@/lib/auth-client";
import { Queue, Tables, Campaigns, Reports } from "./Sections";
import TransferPanel from "./TransferPanel";
import "./restaurant.css";

const sections = [
  ["orders", "Siparişler", ReceiptText],
  ["menu", "Menü", BookOpen],
  ["tables", "Masalar", QrCode],
  ["offers", "Kampanyalar", Percent],
  ["reports", "Raporlar", ChartColumn],
  ["account", "Abonelik", CircleDollarSign],
] as const;
import { request } from "./request";
function message(e: unknown) {
  return e instanceof Error ? e.message : "Tekrar deneyin.";
}
export default function Pilot({
  id,
  demo = false,
  table = 0,
  initialTab,
}: {
  id?: string;
  demo?: boolean;
  table?: number;
  initialTab?: string;
}) {
  const [shop, setShop] = useState<Shop | null>();
  const [orders, setOrders] = useState<MenuOrder[]>([]);
  const [tab, setTab] = useState(sections.some((s) => s[0] === initialTab) ? initialTab : "orders");
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [sync, setSync] = useState("Bağlanıyor");
  const [notice, setNotice] = useState("");
  const [sound, setSound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const audio = useRef<AudioContext | null>(null);
  const known = useRef<Set<string> | null>(null);
  const counter = useRef(0);
  const visited = useRef(false);
  const load = useCallback(async () => {
    try {
      const data: Shop | null = demo
        ? demoShop()
        : (await request("/api/v1/restaurant" + (id ? "?id=" + encodeURIComponent(id) : ""))).shop;
      if (demo && data && table > 0 && table <= data.links.length && !visited.current) {
        visited.current = true;
        const state = readDemo(),
          date = day(new Date());
        const scan = state.scans.find((s) => s.day === date);
        if (scan) scan.scans++;
        else state.scans.push({ day: date, scans: 1 });
        saveDemo(state);
      }
      setShop(data);
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }, [demo, id, table]);
  useEffect(() => {
    void load();
  }, [load]);
  const shopId = shop?.id;
  const topic = shop?.orderTopic;
  useEffect(() => {
    if (demo || table || !topic || !hasSupabaseBrowserEnv()) return;
    const client = getSupabase();
    let active = true;
    const channel = client.channel(topic)
      .on("broadcast", { event: "refresh" }, () => {
        if (active) window.dispatchEvent(new CustomEvent("qrpublish:dashboard-change", { detail: { entity: "order" } }));
      })
      .subscribe(status => {
        if (active) setLive(status === "SUBSCRIBED");
      });
    return () => {
      active = false;
      setLive(false);
      void client.removeChannel(channel);
    };
  }, [demo, table, topic]);
  const refresh = useCallback(async () => {
    if (!shopId || table) return;
    const version = ++counter.current;
    try {
      const data = demo ? readDemo() : await request("/api/v1/menu-orders?id=" + encodeURIComponent(shopId));
      if (version !== counter.current) return;
      const list: MenuOrder[] = data.orders;
      const incoming = list.filter((o) => o.status === "new" && known.current && !known.current.has(o.id));
      if (incoming.length) {
        setNotice("Yeni sipariş · " + incoming.map((o) => "Masa " + o.tableNo).join(", "));
        const ctx = audio.current;
        if (ctx && sound) {
          const tone = ctx.createOscillator(),
            gain = ctx.createGain();
          tone.frequency.value = 880;
          gain.gain.setValueAtTime(0.14, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.48);
          tone.connect(gain).connect(ctx.destination);
          tone.start();
          tone.stop(ctx.currentTime + 0.5);
        }
      }
      known.current = new Set(list.map((o) => o.id));
      setOrders((previous) =>
        previous.length === list.length &&
        list.every((o, i) => o.id === previous[i].id && o.updatedAt === previous[i].updatedAt)
          ? previous
          : list,
      );
      setSync("Güncel");
      setNow(new Date());
      if (data.more) setError("İlk 500 açık sipariş gösteriliyor.");
    } catch {
      if (version === counter.current) setSync("Bağlantı kesildi");
    }
  }, [demo, shopId, table, sound]);
  useEffect(() => {
    if (!shopId || table) return;
    void refresh();
    const retry = setInterval(() => void refresh(), demo ? 10000 : live ? 16000 : 4000);
    const event = (e: Event) => {
      const entity = (e as CustomEvent).detail?.entity;
      if (!entity || entity === "order") void refresh();
    };
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    const change = demo ? "storage" : "qrpublish:dashboard-change";
    window.addEventListener(change, event);
    window.addEventListener("online", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(retry);
      window.removeEventListener(change, event);
      window.removeEventListener("online", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [demo, live, refresh, shopId, table]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  async function update(menu: MenuData) {
    if (!shop || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (demo) {
        const state = readDemo();
        state.shop.dynamic_content = menu;
        state.shop.title = menu.restaurantName;
        state.shop.updated_at = new Date().toISOString();
        saveDemo(state);
      } else await request("/api/v1/restaurant", "PUT", { id: shop.id, menu, version: shop.updated_at });
      await load();
      setNotice("Değişiklikler kaydedildi.");
      if (tab === "menu") setTab("orders");
    } catch (e) {
      setError(message(e));
      if (tab === "menu") throw e;
    } finally {
      setBusy(false);
    }
  }
  async function change(o: MenuOrder, action: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (demo) changeDemo(o, action);
      else await request("/api/v1/menu-orders", "PATCH", { orderId: o.id, action, version: o.updatedAt });
    } catch (e) {
      setError(message(e));
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  if (!shop)
    return (
      <main className="publish">
        <div className="pub-wrap pub-library">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button className="pub-btn" onClick={load}>
                Yeniden dene
              </button>
            </>
          ) : shop === null ? (
            <>
              <h1>İşletmeni kur.</h1>
              <p className="pub-intro">Ürünlerini ekle, masa sayısını seç ve QR kodlarını yazdır.</p>
              <Link href="/dashboard/qrcodes/new?type=menu" className="pub-btn ink">
                Menü oluştur
              </Link>
            </>
          ) : (
            <p>İşletme açılıyor…</p>
          )}
        </div>
      </main>
    );
  const menu = shop.dynamic_content;
  if (demo && table) {
    if (table < 1 || table > shop.links.length || !Number.isInteger(table)) return <p>Masa bulunamadı.</p>;
    return (
      <main className="sheet-page">
        <article className="pub-proof">
          <p>Deneme · Yalnızca bu tarayıcıda</p>
          <MenuSheet menu={menu} now={now} table={table} />
        </article>
        {menu.ordersEnabled && (
          <MenuOrderWidget
            slug={shop.short_slug}
            menu={menuForGuest(menu, now)}
            initialTable={table}
            seat="demo"
            locale="tr"
            demo
          />
        )}
      </main>
    );
  }
  const n = orders.filter((o) => o.status === "new").length;
  const url = demo ? "/demo/tatlici?masa=1" : "/menu/" + shop.short_slug;
  return (
    <div className="cafe">
      <aside className="cafe-side">
        <div className="cafe-brand">
          <Store size={27} />
          <div>
            <b>{menu.restaurantName}</b>
            <small>{demo ? "Deneme işletmesi" : "QR Publish"}</small>
          </div>
        </div>
        <nav aria-label="İşletme">
          {sections.map(([key, name, Icon]) => (
            <button
              key={key}
              aria-current={key === tab ? "page" : undefined}
              onClick={() => {
                setTab(key);
                setError("");
                setNotice("");
              }}
            >
              <Icon size={19} />
              {name}
              {key === "orders" && n > 0 && <em>{n}</em>}
            </button>
          ))}
        </nav>
        <div className="cafe-links">
          <a href={url} target="_blank" rel="noopener noreferrer">
            {demo ? "Masa 1’i dene" : "Menüyü görüntüle"} <ExternalLink size={15} />
          </a>
          {!demo && (
            <>
              <Link href="/dashboard?codes=1">İşletme değiştir</Link>
              <button onClick={() => signOutAndRedirect({ callbackUrl: "/login" })}>
                <LogOut size={16} /> Çıkış yap
              </button>
            </>
          )}
        </div>
      </aside>
      <main className="cafe-main">
        {demo && (
          <div className="cafe-demo">
            Örnek veriler · Siparişler bu tarayıcıda kalır.{" "}
            <a href={url} target="_blank" rel="noopener noreferrer">
              Müşteri ekranını aç ↗
            </a>{" "}
            <a href="/demo/telefon" target="_blank" rel="noopener noreferrer">Telefonla dene ↗</a>
          </div>
        )}
        <header className="cafe-head">
          <div>
            <div className="cafe-date">
              {now.toLocaleDateString("tr-TR", {
                timeZone: "Europe/Istanbul",
                day: "numeric",
                month: "long",
                weekday: "long",
              })}
            </div>
            <h1>{sections.find((s) => s[0] === tab)?.[1]}</h1>
          </div>
          <div className="cafe-actions">
            <button
              className="cafe-btn"
              aria-pressed={sound}
              onClick={async () => {
                try {
                  if (!sound) {
                    audio.current ??= new AudioContext();
                    await audio.current.resume();
                  }
                  setSound(!sound);
                } catch {
                  setError("Ses için tarayıcı izni gerekiyor.");
                }
              }}
            >
              {sound ? <Bell size={16} /> : <BellOff size={16} />}
              {sound ? "Ses açık" : "Sesi aç"}
            </button>
            <button className="cafe-btn" onClick={refresh} title="Listeyi yenile">
              <RefreshCw size={15} />
              {sync === "Güncel" && !demo ? (live ? "Canlı" : "Otomatik yenileme") : sync}
            </button>
          </div>
        </header>
        {(!shop.is_active || !menu.ordersEnabled) && (
          <p className="cafe-warning">
            {!shop.is_active
              ? "Menü pasif. QR kodunuzu etkinleştirin."
              : "Sipariş alımı kapalı. Masalar bölümünden açabilirsiniz."}
          </p>
        )}
        {sync === "Bağlantı kesildi" && (
          <p className="cafe-warning" role="alert">
            Liste güncel olmayabilir. Otomatik olarak yeniden bağlanıyoruz.{" "}
            <button onClick={() => location.reload()}>Sayfayı yenile</button>
          </p>
        )}
        {error && (
          <p role="alert" className="cafe-warning">
            {error}
          </p>
        )}
        {notice && (
          <button
            className="cafe-toast"
            aria-live="polite"
            onClick={() => {
              if (notice.startsWith("Yeni")) setTab("orders");
              setNotice("");
            }}
          >
            {notice} ×
          </button>
        )}
        {tab === "orders" && <Queue orders={orders} change={change} now={now} busy={busy} restaurant={menu.restaurantName} demo={demo} />}
        {tab === "tables" && (
          <Tables key={shop.updated_at} shop={shop} update={update} busy={busy} demo={demo} />
        )}
        {tab === "reports" && <Reports shop={shop} demo={demo} orders={orders} />}
        {tab === "offers" && <Campaigns key={shop.updated_at} menu={menu} update={update} busy={busy} />}
        {tab === "account" && <TransferPanel demo={demo} />}
        {tab === "menu" && (
          <div className="publish">
            <QrEditor demo={demo} key={shop.updated_at} mode="menu" initialMenu={menu} onMenuSave={update} />
          </div>
        )}
      </main>
    </div>
  );
}
