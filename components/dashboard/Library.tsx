"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ContactRound,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Power,
  QrCode as QrIcon,
  Trash2,
  Utensils,
} from "lucide-react";
import { NewFolder } from "./FolderPicker";
import { useSession } from "@/hooks/useSupabaseSession";
import { fetchFolders, deleteFolder, renameFolder, moveToFolder, type QrFolder, deleteQrCode, fetchQrCodes, toggleActive, type QrCode } from "@/lib/supabase";

export default function Library({manageFolders = false}: {manageFolders?: boolean}) {
  const {data:session} = useSession();
  const [folders,setFolders] = useState<QrFolder[]>([]);
  const [folder,setFolder] = useState("all");
  const [selected,setSelected] = useState<string[]>([]);
  const [destination,setDestination] = useState("");
  const [notice,setNotice] = useState("");
  const activeFolder = folders.find(f=>f.id === folder);
  function changeFolder(id:string) {
    setFolder(id);
    setSelected([]);
    setDestination("");
    setNotice("");
  }
  const router=useRouter();
  const [rows, setRows] = useState<QrCode[]>();
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    const current = ++version.current;
    try {
      const [allRows,list] = await Promise.all([fetchQrCodes(), fetchFolders().catch(() => null)]);
      const result = allRows.filter(row => !row.tags?.includes("__trash"));
      if (current === version.current) {
        if(!manageFolders && !new URLSearchParams(location.search).has("codes") && result.length && result.every(r=>r.qr_type==="menu")){router.replace("/dashboard/isletme?id="+result[0].id);return;}
        setRows(result);
        if (list) setFolders(list);
        setSelected([]);
        setError(list ? "" : "Klasörler yüklenemedi.");
      }
    } catch {
      if (current === version.current) setError("Kodlar yüklenemedi. Bağlantını kontrol et.");
    }
  }, [router,manageFolders]);
  useEffect(() => {
    void load();
    const refresh = (event: Event) => {
      if ((event as CustomEvent).detail?.entity === "qr") void load();
    };
    window.addEventListener("qrpublish:dashboard-change", refresh);
    return () => {
      window.removeEventListener("qrpublish:dashboard-change", refresh);
    };
  }, [load]);

  async function change(row: QrCode, remove = false) {
    if (
      busy ||
      (remove &&
        !window.confirm(
          row.title + (row.qr_mode === "static" ? " hesaptan silinsin mi? Basılmış kod çalışmaya devam eder." : " silinsin mi? Bu kodun basılmış bağlantıları da çalışmayı durdurabilir."),
        ))
    )
      return;
    setBusy(true);
    try {
      if (remove) await deleteQrCode(row.id);
      else await toggleActive(row.id, !row.is_active);
      await load();
    } catch {
      setError("İşlem tamamlanamadı. Tekrar dene.");
    } finally {
      setBusy(false);
    }
  }
  async function move() {
    if (busy || !selected.length || !destination) return;
    setBusy(true);
    try {
      await moveToFolder(selected, destination === "none" ? null : destination);
      await load();
      setNotice(selected.length + " kod taşındı.");
      setDestination("");
    } catch (err) { setError(err instanceof Error ? err.message : "Kodlar taşınamadı."); }
    finally {setBusy(false);}
  }
  async function manage(remove: boolean) {
    if (!activeFolder || busy) return;
    if (remove && !window.confirm(activeFolder.name + " klasörü silinsin mi? Kodlar klasörsüz kalacak.")) return;
    const name = remove ? "" : window.prompt("Yeni klasör adı",activeFolder.name)?.trim();
    if (!remove && (!name || name === activeFolder.name)) return;
    setBusy(true);
    try {
      if (remove) {
        await deleteFolder(activeFolder.id);
        changeFolder("all");
      } else if (name) await renameFolder(activeFolder.id, name);
      await load();
    } catch (err) {setError(err instanceof Error ? err.message : "Klasör değiştirilemedi.");}
    finally {setBusy(false);}
  }
  const counts = new Map<string,number>();
  for (const row of rows ?? []) {
    const id=row.folder_id || "none";
    counts.set(id,(counts.get(id) ?? 0)+1);
  }
  const own = (row:QrCode) => !!session?.user?.id && row.user_id === session.user.id;
  const visible = rows?.filter((row) =>
    (folder === "all" || folder === (row.folder_id || "none")) &&
    (row.title + " " + row.short_slug).toLocaleLowerCase("tr").includes(filter.toLocaleLowerCase("tr")),
  );
  const selectable = visible?.filter(own).slice(0,200).map(row=>row.id) ?? [];
  return (
    <section className="pub-library">
      <div className="pub-bar">
        <h1>
          {manageFolders ? "Klasörler" : "Kodlarım"}<span>.</span>
        </h1>
        <Link className="pub-btn" href="/dashboard/vcard-builder"><ContactRound size={17}/> Kartvizit</Link>
        <Link className="pub-btn" href="/dashboard/qrcodes/new?type=menu">
          <Utensils size={17} />
          QR menü
        </Link>
        <Link className="pub-btn ink" href="/dashboard/qrcodes/new">
          <Plus size={18} />
          QR oluştur
        </Link>
      </div>
      <p className="pub-intro">Kodları seçerek birlikte taşıyabilirsin. Klasör değiştiğinde basılmış QR aynı kalır.</p>
      <div className="lib-tools">
        <select aria-label="Klasöre göre filtrele" value={folder} onChange={e=>changeFolder(e.target.value)}>
          <option value="all">Tüm kodlar ({rows?.length ?? 0})</option>
          <option value="none">Klasörsüz ({counts.get("none") ?? 0})</option>
          {folders.map(f=><option key={f.id} value={f.id}>{f.name} ({counts.get(f.id) ?? 0})</option>)}
        </select>
        <NewFolder onCreate={created=>{ setFolders(old=>[created,...old]); setDestination(created.id); setNotice(created.name+" oluşturuldu."); }}/>
        {activeFolder && <>
          <button type="button" className="pub-btn" disabled={busy} onClick={()=>manage(false)}>Adını değiştir</button>
          <button type="button" className="pub-tool" aria-label="Klasörü sil" disabled={busy} onClick={()=>manage(true)}><Trash2 size={16}/></button>
        </>}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="pub-error">
          {error}{" "}
          <button className="underline" onClick={load}>
            Tekrar dene
          </button>
        </p>
      )}
      {rows && rows.length > 0 && (
        <input
          type="search"
          className="pub-search"
          placeholder="Ad veya kısa bağlantı ara"
          aria-label="Kodları ara"
          value={filter}
          onChange={(e) => {setFilter(e.target.value); setSelected([]);}}
        />
      )}
      {!!selectable.length && <div className="lib-selection">
        <label><input type="checkbox" aria-label="Görünen kodları seç" checked={selectable.every(id=>selected.includes(id))}
          onChange={e=>setSelected(e.target.checked ? selectable : [])}/>
          {selected.length ? selected.length+" kod seçildi" : selectable.length===200 ? "İlk 200 kodu seç" : "Tümünü seç"}</label>
        {!!selected.length && <>
          <select aria-label="Hedef klasör" value={destination} onChange={e=>setDestination(e.target.value)}>
            <option value="">Hedef klasör seç</option>
            <option value="none">Klasörsüz</option>
            {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button className="pub-btn ink" disabled={busy || !destination} onClick={move}>Taşı</button>
        </>}
      </div>}
      {!rows && !error && (
        <p role="status" className="pub-intro">
          Yükleniyor…
        </p>
      )}
      {visible?.length === 0 && (
        <div className="pub-empty">
          <QrIcon size={48} />
          <h2>{rows?.length ? "Eşleşen kod yok" : "Henüz bir kodun yok"}</h2>
          {!rows?.length && <p>Bir bağlantı veya menü yayınladığında buradan düzenleyip indirebilirsin.</p>}
        </div>
      )}
      {visible?.map((row) => {
        const fixed = row.qr_mode === "static";
        const file = "/api/v1/qrcodes/" + row.id + "/png";
        const link = "/q/" + encodeURIComponent(row.short_slug);
        return (
          <article key={row.id} className="pub-row">
            <div className="lib-code">
            {own(row) && <input type="checkbox" aria-label={row.title + " seç"} checked={selected.includes(row.id)}
              disabled={busy || (selected.length>=200 && !selected.includes(row.id))}
              onChange={e=>setSelected(e.target.checked ? [...selected,row.id] : selected.filter(id=>id!==row.id))}/>}
            <Image
              unoptimized
              loading="lazy"
              width={68}
              height={68}
              src={file + "?size=180&v=" + encodeURIComponent(row.updated_at ?? "")}
              alt=""
            />
            </div>
            <div className="pub-row-main">
              {row.folder_id && <small>{folders.find(f=>f.id===row.folder_id)?.name}</small>}
              <h2>{row.title}</h2>
              {row.qr_type==="menu" && <Link className="underline" href={"/dashboard/isletme?id="+row.id}>İşletme paneli</Link>}
              {!fixed && <a href={link} target="_blank" rel="noopener noreferrer">
                {link} <ExternalLink size={13} />
              </a>}
            </div>
            <div>
              <strong>
                {row.qr_type === "menu" ? "QR menü" : row.qr_type === "vcard" ? "Kartvizit" : row.qr_type === "url" ? "Bağlantı" : row.qr_type}
              </strong>
              <p>
                {fixed ? "Statik · Hedef sabit" : (row.is_active ? "Aktif" : "Pasif") + " · " + (row.scan_count ?? 0) + " tarama"}
              </p>
            </div>
            <div className="pub-actions">
              <Link
                className="pub-tool"
                aria-label={row.title + " düzenle"}
                href={"/dashboard/qrcodes/" + row.id + "/edit"}
              >
                <Pencil size={17} />
              </Link>
              <a
                className="pub-tool"
                aria-label={row.title + " indir"}
                href={file + "?size=1024&download=1"}
                download
              >
                <Download size={17} />
              </a>
              {!fixed && <button
                className="pub-tool"
                disabled={busy}
                aria-label={row.is_active ? "Pasife al" : "Etkinleştir"}
                onClick={() => change(row)}
              >
                <Power size={17} />
              </button>}
              <button
                className="pub-tool"
                disabled={busy}
                aria-label={row.title + " sil"}
                onClick={() => change(row, true)}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </article>
        );
      })}
      <div className="pub-actions mt-10">
        <Link href="/">Hızlı QR</Link>
        <Link href="/dashboard/bulk">Toplu QR oluştur</Link>
        {manageFolders && <Link href="/dashboard/campaigns">Kampanyalar</Link>}
        <Link href="/dashboard/abonelik">Abonelik</Link>
        <Link href="/dashboard/settings">Ayarlar</Link>
        <Link href="/dashboard/messages">Mesajlar</Link>
        <Link href="/dashboard/reports">Taramalar</Link>
      </div>
    </section>
  );
}
