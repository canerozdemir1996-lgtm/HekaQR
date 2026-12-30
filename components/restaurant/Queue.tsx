"use client";
import { useState } from "react";
import { Clock3, ArrowRight, ReceiptText, Printer } from "lucide-react";
import { OrderSlip } from "./OrderSlip";
import type { MenuOrder } from "@/lib/menu";
import { money, payments, states } from "@/lib/restaurant";

const columns = [
  ["new", "Yeni", "Hazırlamaya başla", "preparing"],
  ["preparing", "Hazırlanıyor", "Teslim edildi", "done"],
  ["done", "Ödeme bekliyor", "", ""],
] as const;
export function Queue({
  orders,
  now,
  change,
  busy,
  restaurant,
  demo,
}: {
  restaurant: string;
  demo: boolean;
  orders: MenuOrder[];
  now: Date;
  change: (o: MenuOrder, action: string) => void;
  busy: boolean;
}) {
  const [history, setHistory] = useState(false);
  const [slip, setSlip] = useState("");
  const selected = orders.find(o => o.id === slip);
  const printButton = (o: MenuOrder) => (
    <button className="ticket-print" onClick={() => setSlip(o.id)} disabled={busy}
      aria-label={"Masa " + o.tableNo + " fiş yazdır"}>
      <Printer size={15} /> Fiş yazdır
    </button>
  );
  const [filter, setFilter] = useState(0);
  const open = orders.filter((o) => o.status !== "cancelled" && !o.paidAt);
  const tables = [...new Set(open.map(o => o.tableNo))].sort((a, b) => a - b);
  const table = tables.includes(filter) ? filter : 0;
  const visible = table ? open.filter(o => o.tableNo === table) : open;
  const totals = new Map<string, number>();
  for (const order of visible) {
    totals.set(order.currency, (totals.get(order.currency) || 0) + Math.round(order.subtotal * 100));
  }
  const historyRows = orders.filter((o) => o.paidAt || o.status === "cancelled").slice(0, 40);
  return (
    <>
      {selected && <OrderSlip order={selected} title={restaurant} demo={demo} close={() => setSlip("")} />}
      <div className="cafe-queue-tools">
      <div className="cafe-switch">
        <button aria-pressed={!history} onClick={() => { setHistory(false); setFilter(0); }}>
          Açık siparişler · {open.length}
        </button>
        <button aria-pressed={history} onClick={() => setHistory(true)}>
          Son kapananlar
        </button>
      </div>
      {!history && !!tables.length && (
        <div className="cafe-table-summary">
          <select aria-label="Masaya göre filtrele" value={table} onChange={e => setFilter(Number(e.target.value))}>
            <option value={0}>Tüm masalar</option>
            {tables.map(n => <option key={n} value={n}>Masa {n}</option>)}
          </select>
          <div aria-live="polite">
            <span>{table ? visible.length + " sipariş" : tables.length + " masa"} · Açık tutar</span>
            <strong>{[...totals].map(([currency, cents]) => money(cents / 100, currency)).join(" + ")}</strong>
          </div>
          {!!table && <button type="button" onClick={() => setFilter(0)}>Tümünü göster</button>}
        </div>
      )}
      </div>
      {!history && !!table && open.some(o => o.tableNo !== table && o.status === "new") && (
        <button className="cafe-btn cafe-other-orders" onClick={() => setFilter(0)}>
          Diğer masalarda yeni sipariş var · Tümünü göster
        </button>
      )}
      {history ? (
        <section className="cafe-box">
          {!historyRows.length && <p>Henüz kapanan sipariş yok.</p>}
          {historyRows.map((o) => (
            <details key={o.id} className="cafe-history">
              <summary>
                Masa {o.tableNo} ·{" "}
                {new Date(o.createdAt).toLocaleString("tr-TR", {
                  timeZone: "Europe/Istanbul",
                  dateStyle: "short",
                  timeStyle: "short",
                })}{" "}
                · {o.paymentMethod ? payments[o.paymentMethod] : states[o.status]} ·{" "}
                {money(o.subtotal, o.currency)}
              </summary>
              {printButton(o)}
              {o.items.map((i) => (
                <p key={i.id}>
                  {i.qty} × {i.name}
                </p>
              ))}
            </details>
          ))}
        </section>
      ) : (
        <div className="cafe-board">
          {columns.map(([key, title, cta, action]) => {
            const rows = visible
              .filter((o) => o.status === key)
              .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
            return (
              <section key={key} className={"board-col col-" + key}>
                <h2>
                  <i />
                  {title}
                  <em>{rows.length}</em>
                </h2>
                {!rows.length && (
                  <div className="board-empty">
                    <ReceiptText size={22} />
                    <span>
                      {key === "new"
                        ? "Yeni siparişler burada görünür."
                        : key === "preparing"
                          ? "Hazırlanan sipariş yok."
                          : "Tüm hesaplar kapalı."}
                    </span>
                  </div>
                )}
                {rows.map((o) => {
                  const minutes = Math.max(0, Math.floor((+now - Date.parse(o.createdAt)) / 60000));
                  return (
                    <article className="ticket" key={o.id}>
                      <header>
                        <h3>Masa {o.tableNo}</h3>
                        <span className={minutes >= 15 ? "late" : ""}>
                          <Clock3 size={14} />
                          {minutes ? minutes + " dk" : "Şimdi"}
                        </span>
                      </header>
                      <small>
                        #{o.id.slice(0, 6).toUpperCase()} ·{" "}
                        {new Date(o.createdAt).toLocaleTimeString("tr-TR", {
                          timeZone: "Europe/Istanbul",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </small>
                      <div className="ticket-lines">
                        {o.items.map((i) => (
                          <div key={i.id}>
                            <b>{i.qty}×</b>
                            <span>{i.name}</span>
                            <span>{money(i.lineTotal, o.currency)}</span>
                          </div>
                        ))}
                      </div>
                      {o.note && <p className="ticket-note">{o.note}</p>}
                      <div className="ticket-total">
                        Toplam <strong>{money(o.subtotal, o.currency)}</strong>
                      </div>
                      {action ? (
                        <button disabled={busy} className="cafe-btn dark" onClick={() => change(o, action)}>
                          {cta}
                          <ArrowRight size={16} />
                        </button>
                      ) : (
                        <div className="ticket-payment">
                          <small>Kasada alınan ödemeyi kaydet</small>
                          {Object.entries(payments).map(([method, label]) => (
                            <button
                              disabled={busy}
                              key={method}
                              className="cafe-btn"
                              onClick={() => {
                                if (
                                  confirm(
                                    "Masa " +
                                      o.tableNo +
                                      " · " +
                                      money(o.subtotal, o.currency) +
                                      " " +
                                      label.toLowerCase() +
                                      " olarak alındı mı?",
                                  )
                                )
                                  change(o, method);
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                      {printButton(o)}
                      <button
                        disabled={busy}
                        className="ticket-cancel"
                        onClick={() => {
                          if (confirm("Masa " + o.tableNo + " siparişi iptal edilsin mi?"))
                            change(o, "cancelled");
                        }}
                      >
                        İptal et
                      </button>
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
