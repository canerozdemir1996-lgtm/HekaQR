"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MenuData, MenuOrder } from "@/lib/menu";
import { formatPublicDateTime, menuCopy, menuStatusLabels } from "@/lib/public-copy";
import type { PublicLocale } from "@/lib/public-locale";
import { quickNotes } from "@/lib/menu-entry";
import { priceNumber } from "@/lib/menu-pricing";

type FlatItem = {
  itemId: string;
  categoryId: string;
  name: string;
  price?: string;
};

type CartItem = FlatItem & { qty: number };
type PublicOrder = MenuOrder & {
  qrId?: string;
  qrSlug?: string;
  restaurantName?: string;
};

const STATUS_STYLE: Record<MenuOrder["status"], string> = {
  new: "bg-red-50 text-red-700 border-red-100",
  preparing: "bg-amber-50 text-amber-700 border-amber-100",
  done: "bg-emerald-50 text-emerald-700 border-emerald-100",
  cancelled: "bg-slate-100 text-slate-600 border-slate-200",
};

function storageKey(slug: string, tableNo: number) {
  return `qr-publish-orders:${slug}:table:${tableNo || "general"}`;
}

function formatTime(value: string | undefined, locale: PublicLocale) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return formatPublicDateTime(value, locale);
}

export function MenuOrderWidget({
  slug,
  menu,
  initialTable,
  seat,
  demo=false,
  locale,
}: {
  slug: string;
  menu: MenuData;
  initialTable: number;
  seat:string;
  demo?:boolean;
  locale: PublicLocale;
}) {
  const pending = useRef<{key:string;id:string}|null>(null);
  const submitting = useRef(false);
  const [restoredKey, setRestoredKey] = useState("");
  const text = menuCopy[locale];
  const statusText = menuStatusLabels[locale];
  const [cart, setCart] = useState<CartItem[]>([]);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [trackedIds, setTrackedIds] = useState<string[]>([]);
  const [myOrders, setMyOrders] = useState<PublicOrder[]>([]);

  const tableCount = Math.max(1, Math.min(999, Number(menu.tableCount || 10)));
  const tableNo = Number.isInteger(initialTable) && initialTable >= 1 && initialTable <= tableCount ? initialTable : 0;
  const hasTable = tableNo > 0;
  const enabled = menu.ordersEnabled !== false;
  const currentStorageKey = useMemo(() => storageKey(slug, tableNo), [slug, tableNo]);
  const draftKey = currentStorageKey + (demo ? ":demo" : "") + ":cart-v1";
  const amount = (n: number, currency = menu.currency) =>
    n.toLocaleString(locale === "tr" ? "tr-TR" : "en-US", { maximumFractionDigits: 2 }) + " " + currency;
  const itemMap = useMemo(() => {
    const map = new Map<string, FlatItem>();
    menu.categories.forEach(category => {
      category.items.forEach(item => {
        if (item.name?.trim() && !item.soldOut && priceNumber(item.price) !== null) {
          map.set(item.id, { itemId: item.id, categoryId: category.id, name: item.name, price: item.price });
        }
      });
    });
    return map;
  }, [menu.categories]);

  // Restore only the same tab and table. Never submit a recovered cart automatically.
  useEffect(() => {
    if (!enabled || !hasTable || restoredKey === draftKey) return;
    setCart([]);
    setNote("");
    setMessage("");
    setOpen(false);
    pending.current = null;
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey) || "null");
      if (!saved || !Number.isFinite(saved.until) || saved.until <= Date.now() ||
          !Array.isArray(saved.cart) || !saved.cart.length || saved.cart.length > 50) return;
      const restored: CartItem[] = [];
      for (const row of saved.cart) {
        const item = itemMap.get(row.itemId);
        if (!item || !Number.isInteger(row.qty) || row.qty < 1 || row.qty > 99 ||
            saved.currency !== menu.currency || item.name !== row.name || item.price !== row.price) {
          setMessage(locale === "tr" ? "Menü değişti. Ürünleri yeniden seçin." : "The menu has changed. Please select your items again.");
          setOpen(true);
          return;
        }
        restored.push({ ...item, qty: row.qty });
      }
      setCart(restored);
      setNote(typeof saved.note === "string" ? saved.note.slice(0, 500) : "");
      if (typeof saved.pending?.key === "string" && /^[a-z0-9-]{36}$/i.test(saved.pending.id)) {
        pending.current = saved.pending;
      }
    } catch { /* Storage may be disabled. */ }
    finally { setRestoredKey(draftKey); }
  }, [draftKey, enabled, hasTable, itemMap, locale, menu.currency, restoredKey]);

  const keepCart = useCallback(() => {
    if (!hasTable || restoredKey !== draftKey) return;
    try {
      if (!cart.length) sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey, JSON.stringify({
        cart, note, currency: menu.currency, until: Date.now() + 30 * 60_000, pending: pending.current,
      }));
    } catch { /* Ordering also works without browser storage. */ }
  }, [cart, draftKey, hasTable, menu.currency, note, restoredKey]);
  useEffect(keepCart, [keepCart]);

  const fetchTrackedOrders = useCallback(async (ids: string[]) => {
    if (!ids.length || !hasTable) {
      setMyOrders([]);
      return;
    }
    if(demo){const local=await import("@/lib/restaurant-demo");setMyOrders(local.readDemo().orders.filter(o=>o.tableNo===tableNo && ids.includes(o.id)));return}
    const res = await fetch(`/api/v1/menu-orders?slug=${encodeURIComponent(slug)}&seat=${encodeURIComponent(seat)}&tableNo=${tableNo}&orderIds=${encodeURIComponent(ids.join(","))}`, {
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : text.fetchOrdersError);
    setMyOrders((json.orders ?? []) as PublicOrder[]);
  }, [demo,seat,hasTable, slug, tableNo, text.fetchOrdersError]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let ids: unknown;
    try { ids = JSON.parse(window.localStorage.getItem(currentStorageKey) || "[]"); } catch { ids = []; }
    if (Array.isArray(ids)) {
      setTrackedIds(ids.filter(id => typeof id === "string").slice(0, 10));
    } else {
      setTrackedIds([]);
    }
    setMyOrders([]);
  }, [currentStorageKey]);

  useEffect(() => {
    if (!enabled || trackedIds.length === 0) return;
    void fetchTrackedOrders(trackedIds).catch(() => undefined);
    const interval = window.setInterval(() => {
      void fetchTrackedOrders(trackedIds).catch(() => undefined);
    }, demo?1200:6000);
    return () => window.clearInterval(interval);
  }, [demo,enabled, fetchTrackedOrders, trackedIds]);

  useEffect(() => {
    if (!enabled) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest("[data-menu-add]") as HTMLElement | null;
      const itemId = button?.dataset.menuAdd;
      if (!itemId) return;
      const item = itemMap.get(itemId);
      if (!item || loading) return;
      setCart(prev => {
        const existing = prev.find(row => row.itemId === itemId);
        if (existing) return prev.map(row => row.itemId === itemId ? { ...row, qty: Math.min(99, row.qty + 1) } : row);
        return [...prev, { ...item, qty: 1 }];
      });
      setOpen(true);
      setMessage("");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [enabled, itemMap,loading]);

  const subtotal = cart.reduce((sum, item) => sum + Math.round((priceNumber(item.price) ?? 0) * 100) * item.qty, 0) / 100;
  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
  const showMessage = message && (message !== text.receivedForTable(tableNo) || myOrders[0]?.status === "new");
  const activeOrderCount = myOrders.filter(order => order.status !== "done" && order.status !== "cancelled").length;

  const changeQty = (itemId: string, delta: number) => {
    setCart(prev => prev
      .map(item => item.itemId === itemId ? { ...item, qty: Math.min(99, item.qty + delta) } : item)
      .filter(item => item.qty > 0));
  };

  const rememberOrder = (order: PublicOrder) => {
    const ids = [order.id, ...trackedIds.filter(id => id !== order.id)].slice(0, 10);
    setTrackedIds(ids);
    setMyOrders(prev => [order, ...prev.filter(item => item.id !== order.id)].slice(0, 10));
    if (typeof window !== "undefined") {
      try { window.localStorage.setItem(currentStorageKey, JSON.stringify(ids)); } catch { /* Order was already accepted. */ }
    }
  };

  const submit = async () => {
    if (!cart.length || submitting.current) return;
    if (!hasTable) {
      setMessage(text.scanTableQr);
      return;
    }
    submitting.current = true;
    setLoading(true);
    setMessage("");
    try {
      const payload={slug,tableNo,note,items:cart.map(i=>({itemId:i.itemId,qty:i.qty,unitPrice:priceNumber(i.price)}))};
      const key=JSON.stringify(payload);
      if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
      keepCart();
      const body={...payload,seat,requestId:pending.current.id};
      if(demo){rememberOrder((await import("@/lib/restaurant-demo")).submitDemo(body));}
      else {
        const res=await fetch("/api/v1/menu-orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal: AbortSignal.timeout(15000)});
        const json=await res.json().catch(()=>({}));
        if(!res.ok||!json.order)throw Error(json.error||text.submitError);
        rememberOrder(json.order);
      }
      pending.current=null;
      try { sessionStorage.removeItem(draftKey); } catch { /* Storage is optional. */ }
      setCart([]);
      setNote("");
      setMessage(text.receivedForTable(tableNo));
    } catch (err) {
      setMessage(err instanceof Error && !(err instanceof DOMException) ? err.message : "Bağlantı kesildi. Aynı sepetle tekrar deneyin.");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  if (!enabled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between rounded-2xl bg-[#10271f] px-4 py-3 text-white shadow-2xl shadow-slate-950/30"
      >
        <span className="text-sm font-black">{text.cart}{totalQty > 0 && " · " + amount(subtotal)}</span>
        <span className="flex items-center gap-2">
          {activeOrderCount > 0 && (
            <span className="rounded-full bg-red-500 px-2.5 py-1 text-[10px] font-black text-white">
              {activeOrderCount} {text.activeOrders}
            </span>
          )}
          <span className="rounded-full bg-[#dcf591] text-[#173128] px-3 py-1 text-xs font-semibold">
            {hasTable ? `${text.tableInline} ${tableNo}` : text.tableRequired} · {totalQty} {text.itemCount}
          </span>
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3">
          <div role="dialog" aria-modal="true" aria-label={text.cart} className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-4 text-slate-950 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-base font-black">{text.orderPanelTitle}</p>
                <p className="text-xs font-semibold text-slate-500">
                  {demo ? (locale === "tr" ? "Deneme siparişi bu tarayıcıda kalır." : "This trial order stays in this browser.") : text.orderPanelSubtle}
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black">{text.close}</button>
            </div>

            {myOrders.length > 0 && (
              <section className="mb-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-black">{text.myOrders}</p>
                  <button type="button" onClick={() => void fetchTrackedOrders(trackedIds).catch(() => undefined)} className="text-xs font-black text-teal-700">
                    {text.refresh}
                  </button>
                </div>
                <div className="space-y-2">
                  {myOrders.map(order => (
                    <div key={order.id} className="rounded-xl bg-white p-3 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-black text-slate-500">{text.tableInline} {order.tableNo} · {formatTime(order.createdAt, locale)}</p>
                          <p className="mt-1 text-sm font-black">{amount(order.subtotal, order.currency)}</p>
                        </div>
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black ${STATUS_STYLE[order.status]}`}>
                          {statusText[order.status]}
                        </span>
                      </div>
                      <p className="mt-2 max-h-8 overflow-hidden text-xs font-semibold text-slate-500">
                        {order.items.map(item => `${item.qty} x ${item.name}`).join(", ")}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="mb-3 grid grid-cols-[auto_1fr] gap-2">
              <div className={`rounded-xl border px-3 py-2 text-sm font-black ${hasTable ? "border-teal-200 bg-teal-50 text-teal-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                {hasTable ? `${text.tableInline} ${tableNo}` : text.noTable}
              </div>
              <input disabled={loading} maxLength={500} aria-label={text.addNote} value={note} onChange={e => setNote(e.target.value)} placeholder={text.addNote} className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-base" />
            </div>
            {cart.length > 0 && (
              <div className="mb-4 flex flex-wrap gap-1.5">
                {quickNotes(cart.map(i => i.name), locale).map(label => {
                  const parts = note.split(" · ");
                  const selected = parts.includes(label);
                  const next = selected ? parts.filter(p => p !== label).join(" · ") : [note, label].filter(Boolean).join(" · ");
                  return <button key={label} type="button" aria-pressed={selected} disabled={loading || next.length > 500}
                    onClick={() => setNote(next)}
                    className="rounded-full border border-[#d7e1d8] bg-[#f6f8f3] px-3 py-2 text-xs font-semibold text-[#234234] aria-pressed:bg-[#204331] aria-pressed:text-white disabled:opacity-50">
                    {label}
                  </button>;
                })}
              </div>
            )}
            {!hasTable && (
              <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700">
                {text.generalMenuWarning}
              </p>
            )}

            <div className="max-h-72 space-y-2 overflow-y-auto">
              {cart.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-center text-sm font-semibold text-slate-500">{text.emptyCart}</p>
              ) : cart.map(item => (
                <div key={item.itemId} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black">{item.name}</p>
                    <p className="text-xs font-semibold text-slate-500">{amount(priceNumber(item.price) ?? 0)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={loading} aria-label={item.name + (locale === "tr" ? " azalt" : " decrease")} onClick={() => changeQty(item.itemId, -1)} className="h-9 w-9 rounded-lg bg-slate-100 font-black">−</button>
                    <span className="w-6 text-center text-sm font-black">{item.qty}</span>
                    <button type="button" disabled={loading || item.qty >= 99} aria-label={item.name + (locale === "tr" ? " artır" : " increase")} onClick={() => changeQty(item.itemId, 1)} className="h-9 w-9 rounded-lg bg-slate-100 font-black">+</button>
                  </div>
                </div>
              ))}
            </div>

            {showMessage && <p role="status" className="mt-3 rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700">{message}</p>}

            <button
              type="button"
              disabled={!cart.length || loading || !hasTable}
              onClick={submit}
              className="mt-4 w-full rounded-2xl bg-[#1c382e] px-4 py-3 text-sm font-black text-white disabled:opacity-50"
            >
              {loading ? text.submitLoading : `${text.submitAction} · ${amount(subtotal)}`}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
