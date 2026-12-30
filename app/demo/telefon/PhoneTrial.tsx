"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { CheckCircle2, Minus, Plus, Radio, Smartphone } from "lucide-react";
import MenuSheet from "@/components/MenuSheet";
import { Queue } from "@/components/restaurant/Queue";
import { createCode } from "@/lib/instant-code";
import type { MenuOrder } from "@/lib/menu";
import { money, states, transition } from "@/lib/restaurant";
import { trialId, trialMenu, receiveTrial, trialNotes } from "@/lib/phone-trial";

const catalog = trialMenu.categories.flatMap((c) => c.items);
type Cart = { itemId: string; qty: number }[];
type Config = { guest: boolean; room: string; expires: number };
const storage = "qrpublish.phone.v1.";
function initialize(): Config | null {
  const guest = new URLSearchParams(location.search).get("masa") === "1";
  const key = storage + (guest ? "guest" : "host");
  const raw = location.hash.slice(1);
  const saved = sessionStorage.getItem(key);
  let config: Config | null = saved ? JSON.parse(saved) : null;
  if (guest && trialId.test(raw)) {
    config = { room: raw, guest, expires: Date.now() + 7200000 };
    history.replaceState(null, "", location.pathname + location.search);
  }
  if (!config || config.expires < Date.now() || !trialId.test(config.room)) {
    if (guest) return null;
    config = { room: crypto.randomUUID(), guest: false, expires: Date.now() + 7200000 };
    sessionStorage.removeItem(storage + "queue");
  }
  sessionStorage.setItem(key, JSON.stringify(config));
  return config;
}

export default function PhoneTrial() {
  const [cfg, setConfig] = useState<Config | null>(null);
  const [online, setOnline] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [orders, setOrders] = useState<MenuOrder[]>([]);
  const records = useRef<MenuOrder[]>([]);
  const [cart, setCart] = useState<Cart>([]);
  const [note, setNote] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [ticket, setTicket] = useState("");
  const channel = useRef<RealtimeChannel | null>(null);
  const pending = useRef("");
  const accepted = useRef("");
  const timer = useRef<number>();
  const [link, setLink] = useState("");

  function send(event: string, payload: object) {
    void channel.current
      ?.send({ type: "broadcast", event, payload })
      .catch(() => setProblem("Bağlantı kesildi. Sayfayı yenileyin."));
  }
  function respond(o: MenuOrder) {
    send("receipt", { id: o.id, status: o.status, paid: !!o.paidAt });
  }
  function save(next: MenuOrder[]) {
    records.current = next;
    setOrders(next);
    sessionStorage.setItem(storage + "queue", JSON.stringify(next));
  }
  function change(row: MenuOrder, action: string) {
    const current = records.current.find((o) => o.id === row.id);
    const next = current && transition(current, action, new Date().toISOString());
    if (!next) return;
    save(records.current.map((o) => (o.id === row.id ? next : o)));
    respond(next);
  }

  useEffect(() => {
    let session: Config | null;
    try {
      session = initialize();
    } catch {
      setProblem("Deneme için bu sekmede site verilerine izin verin.");
      return;
    }
    if (!session) {
      setProblem("Masadaki deneme kodunu tekrar okutun.");
      return;
    }
    const { guest, room, expires } = session;
    setConfig(session);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      setProblem("Deneme bağlantısı yapılandırılmadı.");
      return;
    }
    const client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: "qrpublish-trial",
      },
    });
    const ch = client.channel("qrpublish-trial-" + room);
    channel.current = ch;
    let active = true;
    if (!guest) {
      setLink(location.origin + "/demo/telefon?masa=1#" + room);
      save(JSON.parse(sessionStorage.getItem(storage + "queue") || "[]"));
      ch.on("broadcast", { event: "order" }, ({ payload }) => {
        if (!active) return;
        const row = receiveTrial(payload);
        if (!row) return;
        const old = records.current.find((o) => o.id === row.id);
        if (old) {
          respond(old);
          return;
        }
        if (records.current.length >= 100) {
          setNotice("Deneme sınırına ulaştınız. Yeni bir deneme başlatın.");
          return;
        }
        save([row, ...records.current]);
        setNow(new Date());
        setNotice("Yeni sipariş · Masa 1 · " + money(row.subtotal));
        respond(row);
      }).on("broadcast", { event: "lookup" }, ({ payload }) => {
        const row = records.current.find((o) => o.id === payload?.id);
        if (active && row) respond(row);
      });
    } else {
      accepted.current = sessionStorage.getItem(storage + room) || "";
      ch.on("broadcast", { event: "receipt" }, ({ payload }) => {
        if (
          !active ||
          !payload ||
          typeof payload.id !== "string" ||
          !trialId.test(payload.id) ||
          typeof payload.status !== "string" ||
          !Object.hasOwn(states, payload.status)
        )
          return;
        if (payload.id === pending.current) {
          clearTimeout(timer.current);
          accepted.current = pending.current;
          pending.current = "";
          sessionStorage.setItem(storage + room, accepted.current);
          setWaiting(false);
          setCart([]);
          setNote(0);
          setNotice("");
        }
        if (accepted.current === payload.id)
          setTicket(
            payload.paid === true
              ? "Hesap kapandı"
              : payload.status === "new"
                ? "Siparişiniz panele ulaştı"
                : states[payload.status as MenuOrder["status"]],
          );
      });
    }
    ch.subscribe((status) => {
      if (!active) return;
      const ready = status === "SUBSCRIBED";
      setOnline(ready);
      setProblem(ready ? "" : "Bağlantı kesildi. Yeniden bağlanılıyor…");
      if (ready && guest && accepted.current) send("lookup", { id: accepted.current });
    });
    const refresh = () => {
      if (active && !document.hidden && guest && accepted.current) send("lookup", { id: accepted.current });
    };
    const clock = window.setInterval(() => {
      setNow(new Date());
      refresh();
    }, 15000);
    const expire = window.setTimeout(
      () => {
        active = false;
        void client.removeChannel(ch);
        clearInterval(clock);
        setOnline(false);
        setLink("");
        setProblem(
          guest ? "Deneme bitti. Yeni kodu okutun." : "Deneme bitti. Yeni bir kod için sayfayı yenileyin.",
        );
      },
      Math.max(0, expires - Date.now()),
    );
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearTimeout(timer.current);
      clearInterval(clock);
      clearTimeout(expire);
      document.removeEventListener("visibilitychange", refresh);
      void client.removeChannel(ch);
      channel.current = null;
    };
  }, []);

  function adjust(itemId: string, delta: number) {
    if (waiting || !catalog.some((row) => row.id === itemId)) return;
    pending.current = "";
    setNotice("");
    setCart((old) =>
      old.some((i) => i.itemId === itemId)
        ? old
            .map((i) => (i.itemId === itemId ? { itemId, qty: Math.min(99, i.qty + delta) } : i))
            .filter((i) => i.qty > 0)
        : [...old, { itemId, qty: 1 }],
    );
  }
  function submit() {
    if (!online || !cart.length || waiting) return;
    pending.current ||= crypto.randomUUID();
    setWaiting(true);
    setNotice("");
    send("order", { id: pending.current, items: cart, note });
    timer.current = window.setTimeout(() => {
      setWaiting(false);
      setNotice("Panelden onay gelmedi. Bilgisayarda sekmeyi açık tutup tekrar deneyin.");
    }, 7000);
  }
  if (!cfg) return <main className="trial-loading">{problem || "Deneme açılıyor…"}</main>;
  if (cfg.guest) {
    const total = cart.reduce((s, i) => s + i.qty * Number(catalog.find((c) => c.id === i.itemId)?.price), 0);
    return (
      <main className="sheet-page trial-shop">
        <article
          className="pub-proof"
          onClick={(e) => {
            const id = (e.target as HTMLElement).closest<HTMLElement>("[data-menu-add]")?.dataset.menuAdd;
            if (id) adjust(id, 1);
          }}
        >
          <p className="trial-badge">
            {online ? "Deneme · Gerçek sipariş gönderilmez" : problem || "Bağlanıyor…"}
          </p>
          <MenuSheet menu={trialMenu} now={now} table={1} />
        </article>
        {(cart.length > 0 || ticket) && (
          <aside className="trial-cart" aria-label="Sepet">
            {ticket && (
              <p role="status">
                <CheckCircle2 size={17} /> {ticket}
              </p>
            )}
            {cart.map((i) => (
              <div key={i.itemId}>
                <b>{catalog.find((c) => c.id === i.itemId)?.name}</b>
                <button aria-label="Azalt" disabled={waiting} onClick={() => adjust(i.itemId, -1)}>
                  <Minus size={16} />
                </button>
                {i.qty}
                <button aria-label="Artır" disabled={waiting} onClick={() => adjust(i.itemId, 1)}>
                  <Plus size={16} />
                </button>
              </div>
            ))}
            {!!cart.length && (
              <>
                <select
                  aria-label="Sipariş notu"
                  value={note}
                  disabled={waiting}
                  onChange={(e) => {
                    pending.current = "";
                    setNote(Number(e.target.value));
                  }}
                >
                  {trialNotes.map((n, i) => (
                    <option value={i} key={i}>
                      {n || "Not ekle (isteğe bağlı)"}
                    </option>
                  ))}
                </select>
                {notice && <p role="alert">{notice}</p>}
                <button className="trial-send" disabled={!online || waiting} onClick={submit}>
                  {waiting ? "Panelden onay bekleniyor…" : "Siparişi gönder · " + money(total)}
                </button>
              </>
            )}
          </aside>
        )}
      </main>
    );
  }
  const src = createCode(link, "#18382c", false);
  return (
    <main className="cafe-admin trial-board">
      <div className="cafe-main">
        <div className="trial-brand">
          <b>QR Publish</b>
          <span>
            <Radio size={15} /> {online ? "Bağlı" : "Bağlanıyor…"}
          </span>
        </div>
        <section className="trial-intro">
          {src && online && (
            <a href={link} target="_blank" rel="noreferrer" aria-label="Masa 1 menüsünü aç">
              <Image src={src} width={210} height={210} unoptimized alt="Masa 1 QR kodu" />
            </a>
          )}
          <div>
            <small>
              <Smartphone size={15} /> DİLİM PASTANESİ · MASA 1
            </small>
            <h1>Telefonunla sipariş ver</h1>
            <p>
              Kodu telefonunun kamerasıyla okut. Bir ürün seçip siparişi gönder. Bu sekme açıkken siparişin
              aşağıda görünecek.
            </p>
            <p>İki saatlik deneme. Gerçek satış veya ödeme kaydı oluşmaz.</p>
            <button
              type="button"
              onClick={() => {
                if (confirm("Deneme siparişleri temizlensin ve yeni QR oluşturulsun mu?")) {
                  sessionStorage.removeItem(storage + "host");
                  location.reload();
                }
              }}
            >
              Yeni deneme başlat
            </button>
          </div>
        </section>
        {problem && (
          <p role="alert" className="cafe-warning">
            {problem}
          </p>
        )}
        <div className="cafe-head">
          <h2>Siparişler</h2>
          <strong role="status">{notice}</strong>
        </div>
        <Queue restaurant={trialMenu.restaurantName} demo orders={orders} now={now} change={change} busy={!online} />
      </div>
    </main>
  );
}
