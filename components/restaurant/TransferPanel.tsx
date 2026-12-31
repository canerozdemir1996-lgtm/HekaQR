"use client";
import { useCallback, useEffect, useState } from "react";
import { copyToClipboard } from "@/lib/clipboard";
import { money } from "@/lib/restaurant";
import { request } from "./request";
type Row = {
  id: string;
  reference: string;
  user_id: string;
  amount: number;
  status: "reported" | "approved" | "requested" | "rejected" | "withdrawn";
  expires_at?: string;
  created_at: string;
};
type Config = { iban?: string; recipient?: string; amount: number };
const status = {
  requested: "Havale bekleniyor",
  reported: "İnceleniyor",
  approved: "Onaylandı",
  rejected: "Reddedildi",
  withdrawn: "Talep iptal edildi",
};
export default function TransferPanel({ demo = false, owner = false }: { demo?: boolean; owner?: boolean }) {
  const [data, setData] = useState<{ configured:boolean; config: Config | null; rows: Row[] }>();
  const [notice, setNotice] = useState("");
  async function copy(value:string, label:string) {
    setNotice(await copyToClipboard(value) ? label+" kopyalandı." : "Kopyalanamadı. Metni seçip kopyalayın.");
  }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (demo) return;
    const result = await request("/api/billing/transfers" + (owner ? "?owner=1" : ""));
    setData(result);
    setError("");
  }, [demo, owner]);
  useEffect(() => {
    void load().catch(() => setError(owner
      ? "Havale onayları için hesap sahibi olarak iki adımlı doğrulama ile giriş yapın."
      : "Havale hizmeti şu an kullanılamıyor."));
  }, [load]);
  async function send(action: string, id?: string) {
    if (busy) return;
    setNotice("");
    setBusy(true);
    setError("");
    try {
      await request("/api/billing/transfers", "POST", { id, action, amount: data?.config?.amount });
      setData(undefined);
      await load();
      setNotice(action==="report" ? "Ödeme bildiriminiz alındı. Tekrar havale yapmayın." :
        action==="withdraw" ? "Ödenmemiş talep iptal edildi." : action==="request" ? "Havale bilgileri hazır." : "İnceleme kaydedildi.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }
  const c = data?.config;
  const iban = c?.iban;
  const pending = data?.rows.find((r) => r.status === "requested" || r.status === "reported");
  return (
    <section className="cafe-box cafe-form transfer-box">
      <h2>{owner ? "Banka hareketiyle karşılaştır" : "QR Publish aboneliği"}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!demo && !data && !error && <p role="status">Havale durumu kontrol ediliyor…</p>}
      {!demo && (error || owner || pending) && <button className="cafe-btn" disabled={busy} onClick={()=>
        void load().catch(()=>setError("Havale durumu yenilenemedi."))}>Durumu yenile</button>}
      {owner && data && !data.configured && <p>Yeni talepler kapalı. Hosting ayarlarında TRANSFER_IBAN ve TRANSFER_RECIPIENT değerlerini kontrol edin.</p>}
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
          {pending?.status === "requested" ? (
            <>
              {iban && c?.recipient && Number(pending.amount)===c.amount ? <>
                <strong>{money(pending.amount)} · {c.recipient}</strong>
                <div className="transfer-detail"><span>{iban.match(/.{1,4}/g)?.join(" ")}</span>
                  <button className="cafe-btn" onClick={()=>copy(iban,"IBAN")}>IBAN kopyala</button></div>
                <div className="transfer-detail"><span>Açıklama <b>{pending.reference}</b></span>
                  <button className="cafe-btn" onClick={()=>copy(pending.reference,"Açıklama")}>Açıklamayı kopyala</button></div>
                <p>Havale açıklamasına bu kodu yazın. Onaylanana kadar ikinci ödeme göndermeyin.</p>
              </> : <p>Ödeme bilgileri değişti. Yeni havale yapmayın. Önceden ödediyseniz bildiriminizi iletin.</p>}
              <button className="cafe-btn dark" disabled={busy} onClick={() => {
                if (confirm(pending.reference+" koduyla "+money(pending.amount)+" tutarında havale yaptınız mı?"))
                  void send("report", pending.id);
              }}>Havaleyi yaptım</button>
              <button className="cafe-btn" disabled={busy} onClick={()=>{
                if (confirm("Henüz ödeme yapmadıysanız talebi iptal edebilirsiniz. İptal edilsin mi?"))
                  void send("withdraw",pending.id);
              }}>Ödeme yapmadım, talebi iptal et</button>
            </>
          ) : pending ? (
            <p>Havale bildiriminiz incelemede. Tekrar ödeme göndermeyin.</p>
          ) : !c ? (
            <p>Havale bilgileri henüz tanımlanmadı. <a className="underline" href="/pricing">Planları inceleyin</a></p>
          ) : (
            <button className="cafe-btn dark" disabled={busy} onClick={() => send("request")}>
              Havale bilgilerini al · {money(c.amount)}
            </button>
          )}
        </>
      )}
      {data?.rows.filter(r=>owner || r.status!=="requested").map((r) => (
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
