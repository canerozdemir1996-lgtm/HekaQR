"use client";
import { useCallback, useEffect, useState } from "react";
import { money } from "@/lib/restaurant";
import { request } from "./request";
type Row = {
  id: string;
  reference: string;
  user_id: string;
  amount: number;
  status: "reported" | "approved" | "requested" | "rejected";
  expires_at?: string;
  created_at: string;
};
type Config = { iban: string; recipient: string; amount: number };
const status = {
  requested: "Havale bekleniyor",
  reported: "İnceleniyor",
  approved: "Onaylandı",
  rejected: "Reddedildi",
};
export default function TransferPanel({ demo = false, owner = false }: { demo?: boolean; owner?: boolean }) {
  const [data, setData] = useState<{ config: Config | null; rows: Row[] }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!demo) setData(await request("/api/billing/transfers" + (owner ? "?owner=1" : "")));
  }, [demo, owner]);
  useEffect(() => {
    void load().catch(() => setError("Havale hizmeti şu an kullanılamıyor."));
  }, [load]);
  async function send(action: string, id?: string) {
    setBusy(true);
    setError("");
    try {
      await request("/api/billing/transfers", "POST", { id, action, amount: data?.config?.amount });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }
  const c = data?.config;
  const pending = data?.rows.find((r) => r.status === "requested" || r.status === "reported");
  return (
    <section className="cafe-box cafe-form">
      <h2>{owner ? "Banka hareketiyle karşılaştır" : "QR Publish aboneliği"}</h2>
      {error && <p role="alert">{error}</p>}
      {demo ? (
        <p>
          Deneme ücretsizdir. Bu ekrandan para gönderilmez. İşletme hesabında aylık Starter planı için havale
          bildirebilirsin.
        </p>
      ) : !data ? null : owner ? (
        <p>
          {data.rows.length
            ? "Onay, Starter planını bir ay etkinleştirir. Banka hesabındaki tutarı ve açıklamayı kontrol edin."
            : "Bekleyen bildirim yok."}
        </p>
      ) : (
        <>
          <p>
            Starter · Bir aylık kullanım. Bankadan yapılan ödeme kontrol edilince plan etkinleşir. Otomatik
            yenileme yok.
          </p>
          {!c ? (
            <p>Havale bilgileri henüz tanımlanmadı.</p>
          ) : pending?.status === "requested" ? (
            <>
              <strong>
                {money(pending.amount)} · {c.recipient}
              </strong>
              <p>{c.iban}</p>
              <p>
                Açıklamaya bu kodu yazın <b>{pending.reference}</b>
              </p>
              <button className="cafe-btn dark" disabled={busy} onClick={() => send("report", pending.id)}>
                Havaleyi yaptım
              </button>
            </>
          ) : pending ? (
            <p>Havale bildiriminiz incelemede.</p>
          ) : (
            <button className="cafe-btn dark" disabled={busy} onClick={() => send("request")}>
              Havale bilgilerini al · {money(c.amount)}
            </button>
          )}
        </>
      )}
      {data?.rows.map((r) => (
        <article key={r.id} className="offer-row">
          <strong>
            {r.reference} · {money(r.amount)} · {status[r.status]}
          </strong>
          <p>
            {new Date(r.created_at).toLocaleDateString("tr-TR")}
            {r.expires_at ? " · Dönem sonu " + new Date(r.expires_at).toLocaleDateString("tr-TR") : ""}
          </p>
          {owner && (
            <>
              <p>Hesap {r.user_id}</p>
              <button
                className="cafe-btn dark"
                disabled={busy}
                onClick={() => {
                  if (confirm(r.reference + " için " + money(r.amount) + " banka hesabına geçti mi?"))
                    void send("approve", r.id);
                }}
              >
                Onayla
              </button>
              <button
                className="cafe-btn"
                disabled={busy}
                onClick={() => {
                  if (confirm("Bildirim reddedilsin mi?")) void send("reject", r.id);
                }}
              >
                Reddet
              </button>
            </>
          )}
        </article>
      ))}
    </section>
  );
}
