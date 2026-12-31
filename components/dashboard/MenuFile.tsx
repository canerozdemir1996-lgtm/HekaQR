"use client";

import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { day } from "@/lib/restaurant";
import type { MenuData } from "@/lib/menu";
import { embedProductPhoto, maxMenuBytes, readMenuFile, writeMenuFile, type MenuFile } from "@/lib/menu-file";

export default function MenuFileControl({menu,apply,disabled}:{
  menu:MenuData;
  apply:(catalog:MenuFile["menu"] | MenuData)=>void;
  disabled:boolean;
}) {
  const [preview,setPreview]=useState<MenuFile>();
  const [undo,setUndo]=useState<MenuData>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  async function download() {
    if (busy) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const file=await writeMenuFile(menu,embedProductPhoto);
      const a=document.createElement("a");
      a.href=URL.createObjectURL(file);
      a.download="qrpublish-menu-"+day(new Date())+".json";
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      setMessage("Menü ve ürün fotoğrafları için indirme başlatıldı.");
    } catch(e) {setError(e instanceof Error ? e.message : "Yedek hazırlanamadı.");}
    finally {setBusy(false);}
  }
  async function inspect(file:File) {
    setPreview(undefined); setError(""); setMessage(""); setBusy(true);
    try {
      if (file.size>maxMenuBytes) throw Error("20 MB veya daha küçük bir dosya seçin.");
      const parsed=readMenuFile(await file.text());
      for (const entry of parsed.menu.categories.flatMap(group=>[group,...group.items])) {
        if (!entry.image) continue;
        const img=new Image();
        img.src=entry.image;
        await img.decode();
      }
      setPreview(parsed);
    } catch(e) {
      setError(e instanceof SyntaxError || e instanceof DOMException ? "Dosya veya fotoğraf okunamadı. Başka bir yedek seçin." :
        e instanceof Error ? e.message : "Yedek açılamadı.");
    } finally {setBusy(false);}
  }
  const controlsDisabled=disabled||busy;
  const items=preview?.menu.categories.flatMap(c=>c.items) || [];
  return <details className="menu-file">
    <summary>Menü yedeği</summary>
    <p>Formdaki ürünleri, fotoğrafları, fiyatları, masa sayısını ve kampanyaları cihazına kaydet. Siparişler, ödeme bilgileri ve masa bağlantıları dosyaya girmez.</p>
    <div className="menu-file-actions">
      <button type="button" className="pub-btn" onClick={download} disabled={controlsDisabled}><Download size={16}/> Yedek indir</button>
      <label className="pub-btn"><Upload size={16}/> Yedek aç
        <input type="file" accept=".json,application/json" disabled={controlsDisabled} onChange={event=>{
          const file=event.currentTarget.files?.[0];
          event.currentTarget.value="";
          if(file) void inspect(file);
        }}/>
      </label>
    </div>
    {busy && <p role="status">Menü ve görseller kontrol ediliyor…</p>}
    {error && <p className="pub-error" role="alert">{error}</p>}
    {preview && <section aria-label="Yedek içeriği">
      <strong>{preview.menu.restaurantName}</strong>
      <p>{new Date(preview.savedAt).toLocaleDateString("tr-TR")} · {preview.menu.categories.length} kategori · {items.length} ürün · {items.filter(i=>i.image).length} fotoğraf</p>
      <p>{preview.menu.discounts.length} kampanya · {preview.menu.tableCount ?? 10} masa · Sipariş {preview.menu.ordersEnabled===false ? "kapalı" : "açık"}</p>
      <p>Formdaki menü değişecek. Yayındaki menü ancak kaydettikten sonra güncellenir.</p>
      <div className="menu-file-actions">
        <button type="button" className="pub-btn ink" disabled={controlsDisabled} onClick={()=>{
          setUndo(menu);
          apply(preview.menu);
          setPreview(undefined);
          setMessage("Yedek forma alındı. Fiyatları ve kampanyaları kontrol edip kaydet.");
        }}>Forma aktar</button>
        <button type="button" className="pub-btn" onClick={()=>setPreview(undefined)}>Vazgeç</button>
      </div>
    </section>}
    {message && <p role="status">{message}</p>}
    {undo && <button className="underline" type="button" disabled={controlsDisabled} onClick={()=>{
      apply(undo);setMessage("Aktarım öncesindeki forma dönüldü.");setUndo(undefined);setPreview(undefined);
    }}>Aktarımı geri al</button>}
  </details>;
}
