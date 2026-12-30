"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/hooks/useSupabaseSession";
import { withNextParam } from "@/lib/auth-redirect";
import { ArrowLeft, ArrowRight, Check, Download, ImagePlus, QrCode as QrIcon } from "lucide-react";
import VCardPageClient, { type VCardData } from "@/app/card/[slug]/VCardPageClient";
import { createCode, downloadCode, webAddress } from "@/lib/instant-code";
import { preparePhoto } from "@/lib/menu-photo";
import { generateVCF } from "@/lib/contact-card";
import { getPublicAppOrigin } from "@/lib/publicOrigin";
import { createQrCode, updateQrCode, type QrCode } from "@/lib/supabase";
import FolderPicker from "./FolderPicker";

const draftKey = "qrpublish.card.draft.v1";
const styles = [
  ["executive", "Orman", "#205340", "#122f26"],
  ["clean", "Mürekkep", "#264979", "#172846"],
  ["soft", "Tarçın", "#9e472c", "#542b23"],
  ["dark", "Gece", "#6248aa", "#272441"],
] as const;
const blank: VCardData = {
  firstName: "", lastName: "", template: "executive", accentColor: styles[0][2], coverColor: styles[0][3],
};
const example = { firstName: "Deniz", lastName: "Kaya", title: "Pastacı", company: "Kıyı Pastanesi", website: "kiyi.example" };
const core = [
  ["firstName", "Ad", "Deniz"], ["lastName", "Soyad", "Kaya"],
  ["title", "Ünvan", "Pastacı"], ["company", "Şirket", "Kıyı Pastanesi"],
  ["phone", "Telefon", "+90 5…"], ["email", "E-posta", "ad@ornek.com"],
] as const;
const more = [
  ["website", "Web sitesi"], ["whatsapp", "WhatsApp"], ["instagram", "Instagram"], ["linkedin", "LinkedIn"],
  ["address", "Adres"], ["city", "Şehir"], ["country", "Ülke"], ["department", "Departman"],
  ["phone2", "İkinci telefon"], ["email2", "İkinci e-posta"],
] as const;
type Field = typeof more[number][0] | typeof core[number][0];

export default function CardStudio({guest, resume, editing}: {guest?: boolean; resume?: boolean; editing?: QrCode}) {
  const router = useRouter();
  const { status } = useSession();
  const [data, setData] = useState<VCardData>(editing?.vcard_data || blank);
  const [folder, setFolder] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!resume && !guest) return;
    try {
      const stored = sessionStorage.getItem(draftKey);
      if (stored) {
        const draft = JSON.parse(stored);
        if (Date.now() - draft.time < 1800000) setData(draft.data);
        else sessionStorage.removeItem(draftKey);
      }
    } catch { /* The form also works without browser storage. */ }
  }, [resume, guest]);
  const fullName = [data.firstName, data.lastName].join(" ").trim();
  const preview = fullName || data.phone || data.email || data.website || data.company || data.title
    ? data : {...data, ...example};
  const valid = !!fullName && (!data.website || !!webAddress(data.website)) && !busy;
  const update = (values: Partial<VCardData>) => setData(old => ({...old, ...values}));
  function input(key: Field, label: string, placeholder?: string) {
    return <label key={key}>{label}
      <input type={key.startsWith("email") ? "email" : key.startsWith("phone") ? "tel" : "text"}
        maxLength={key === "firstName" || key === "lastName" ? 100 : 255}
        value={data[key] ?? ""} placeholder={placeholder} onChange={e => update({[key]: e.target.value})}/>
    </label>;
  }
  async function upload(key: "avatar" | "coverImage", file: File) {
    setBusy(true);
    setError("");
    try { update({[key]: await preparePhoto(file)}); }
    catch (e) { setError(e instanceof Error ? e.message : "Görsel hazırlanamadı."); }
    finally { setBusy(false); }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!fullName) return setError("Ad veya soyad gir.");
    if (!valid) return setError("Web adresini kontrol et.");
    const card = {...data, firstName: data.firstName?.trim() || "", lastName: data.lastName?.trim() || ""};
    const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (action === "download") {
      const code = createCode(generateVCF(card), "#152b23", false);
      if (!code) return setError("Bilgiler QR koduna sığmadı. Açıklamayı kısalt veya kartvizitini yayınla.");
      try { await downloadCode(code, "png", "rehber-qr"); }
      catch { setError("İndirme başlatılamadı. Yeniden dene."); }
      return;
    }
    if (guest) {
      try { sessionStorage.setItem(draftKey, JSON.stringify({time:Date.now(), data:card})); }
      catch { return setError("Bu sekmede taslak saklanamadı. Tarayıcıda site verilerine izin ver."); }
      const next = "/dashboard/vcard-builder?draft=1";
      router.push(status === "unauthenticated" ? withNextParam("/login", next) : next);
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        const original = editing.vcard_data;
        const oldName = [original?.firstName, original?.lastName].join(" ").trim();
        await updateQrCode(editing.id, {
          vcard_data: card, ...(editing.title === oldName ? { title: fullName } : {}),
        });
      } else {
        const slug = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
        await createQrCode({
          title: fullName, short_slug: slug, target_url: getPublicAppOrigin() + "/card/" + slug,
          qr_mode: "dynamic", qr_type: "vcard", is_dynamic: true, folder_id: folder || null, vcard_data: card,
        });
      }
      if (resume) {
        try { sessionStorage.removeItem(draftKey); } catch { /* Storage may be blocked. */ }
      }
      router.replace("/dashboard?codes=1");
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Kartvizit kaydedilemedi.");
    }
  }
  return <section className="pub-editor studio">
    {!guest && <Link href="/dashboard?codes=1" className="pub-dynamic"><ArrowLeft size={16}/> Kodlarıma dön</Link>}
    <h1>Dijital kartvizit<span>.</span></h1>
    <p className="pub-intro">İletişim bilgilerini doğrudan rehbere aktar veya güncellenebilir bir kartvizit paylaş.</p>
    <div className="pub-columns">
      <form className="pub-form" onSubmit={save}>
        <div className="studio-fields">{core.map(([key, label, hint]) => input(key, label, hint))}</div>
        <details>
          <summary>Bağlantılar, adres ve diğer bilgiler</summary>
          <div className="studio-fields">{more.map(([key, label]) => input(key, label))}</div>
          <label>Kısa açıklama<textarea maxLength={600} rows={2} value={data.bio ?? ""} onChange={e => update({bio:e.target.value})}/></label>
        </details>
        <fieldset>
          <legend>Kartvizit tasarımı</legend>
          <div className="studio-styles">
            {styles.map(([template, label, accentColor, coverColor]) =>
              <button type="button" key={template} aria-pressed={data.template===template}
                onClick={() => update({template, accentColor, coverColor})}>
                <i style={{background:accentColor}}>{data.template===template && <Check size={14}/>}</i>{label}
              </button>)}
          </div>
        </fieldset>
        <div className="studio-images">
          {(["avatar", "coverImage"] as const).map(key => <div key={key}>
            <label className="pub-btn"><ImagePlus size={16}/>{key === "avatar" ? "Fotoğraf" : "Kapak"} {data[key] ? "değiştir" : "ekle"}
              <input className="sr-only" type="file" disabled={busy} accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={e => { const file = e.target.files?.[0]; if (file) void upload(key, file); e.target.value = ""; }}/>
            </label>
            {data[key] && <button type="button" onClick={() => update({[key]:undefined})}>Kaldır</button>}
          </div>)}
        </div>
        {!guest && !editing && <FolderPicker value={folder} change={setFolder}/>}
        {error && <p className="pub-error" role="alert">{error}</p>}
        <div className="studio-actions">
          {guest && <button className="pub-btn" type="submit" value="download" disabled={busy}>
            <Download size={17}/> Rehber QR indir
          </button>}
          <button type="submit" value="publish" className="pub-btn ink" disabled={busy}>
            {guest ? "Hesabımla devam et" : editing ? "Değişiklikleri kaydet" : "Kartviziti yayınla"} <ArrowRight size={16}/>
          </button>
          {!guest && <button type="submit" value="download" disabled={busy} className="pub-btn">
            <QrIcon size={17}/> Rehber QR indir
          </button>}
        </div>
        <p className="studio-hint">Rehber QR ücretsizdir. İletişim bilgileri kodun içindedir, fotoğraf ve tasarım eklenmez.
          {" "}Tasarımlı kartviziti yayınladığında bağlantıyı açan herkes bilgilerini görebilir.
          {guest && " Hesabına geçerken taslak bu sekmede saklanır."}</p>
        {editing && <Link className="underline" href={"/dashboard/qrcodes/" + editing.id + "/edit?advanced=1"}>Gelişmiş ayarlar ve içerik blokları</Link>}
      </form>
      <aside className="studio-preview">
        <p>{preview === data ? "Kartvizit önizlemesi" : "Örnek kartvizit"}</p>
        <div inert>
          <VCardPageClient preview qr={{id:"preview", short_slug:"preview", title: fullName, vcard_data:preview}}/>
        </div>
      </aside>
    </div>
  </section>;
}
