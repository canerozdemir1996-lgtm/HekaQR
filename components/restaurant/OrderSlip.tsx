"use client";

import { useEffect, useRef, useState } from "react";
import "./slip.css";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import type { MenuOrder } from "@/lib/menu";
import { money, payments, states } from "@/lib/restaurant";

const formats = ["58 mm", "80 mm", "A4"] as const;
const key = "qrpublish.paper.v1";

export function OrderSlip({ order, title, demo, close }: {
  order: MenuOrder;
  title: string;
  demo: boolean;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState<string>(() => {
    try { return formats.find(f => f === localStorage.getItem(key)) ?? "80 mm"; }
    catch { return "80 mm"; }
  });
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const number = order.id.slice(0, 6).toUpperCase();
  return createPortal(
    <dialog ref={dialog} onCancel={close} aria-labelledby="slip-heading" className="slip-dialog">
      <div className="slip-tools">
        <header><h2 id="slip-heading">Sipariş fişi</h2><button onClick={close} aria-label="Kapat"><X size={20} /></button></header>
        <div role="group" aria-label="Kâğıt boyutu">
          {formats.map(f => <button key={f} aria-pressed={size === f} onClick={() => {
            setSize(f);
            try { localStorage.setItem(key, f); } catch {}
          }}>{f}</button>)}
        </div>
      </div>
      <article className="order-slip" data-paper={size}>
        {demo && <strong>DENEME</strong>}
        <h3>{title}</h3>
        <h4>Masa {order.tableNo} · #{number}</h4>
        <p>{new Date(order.createdAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" })}</p>
        <strong>{order.status === "cancelled" ? "İPTAL" : order.paymentMethod ? "Ödendi · " + payments[order.paymentMethod] : states[order.status]}</strong>
        <hr />
        {order.items.map(item => <div key={item.id}>
          <b>{item.qty} × {item.name}</b><span>{money(item.lineTotal,order.currency)}</span>
        </div>)}
        {order.note && <aside><b>Sipariş notu</b><p>{order.note}</p></aside>}
        <hr />
        <div><b>Toplam</b><strong>{money(order.subtotal,order.currency)}</strong></div>
        <footer>Sipariş bilgi fişi<br />Mali değeri yoktur.</footer>
      </article>
      <div className="slip-tools">
        <p>Yazdırma ekranında aynı kâğıt boyutunu seç. Termal yazıcıda kenar boşluklarını ve üst bilgi / alt bilgiyi kapat.</p>
        <button className="slip-submit" onClick={() => window.print()}><Printer size={17} /> Yazdır veya PDF kaydet</button>
      </div>
    </dialog>, document.body,
  );
}
