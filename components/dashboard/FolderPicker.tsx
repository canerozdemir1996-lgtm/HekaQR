"use client";

import { useEffect, useState } from "react";
import { createFolder, fetchFolders, type QrFolder } from "@/lib/supabase";
import { FolderPlus } from "lucide-react";

export function NewFolder({ onCreate }: { onCreate: (folder: QrFolder) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  async function add() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      onCreate(await createFolder(name.trim()));
      setName("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Klasör oluşturulamadı.");
    } finally { setBusy(false); }
  }
  return open ? (
    <div className="lib-add">
      <input aria-label="Klasör adı" autoFocus maxLength={80} placeholder="Örn. Ambalajlar" value={name}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter" || e.key === "Escape") e.preventDefault();
          if (e.key === "Enter") void add();
          if (e.key === "Escape" && !busy) setOpen(false);
        }}/>
      <button type="button" className="pub-btn ink" disabled={!name.trim() || busy} onClick={add}>Ekle</button>
      <button type="button" disabled={busy} onClick={() => setOpen(false)}>Vazgeç</button>
      {error && <span role="alert" className="pub-error">{error}</span>}
    </div>
  ) : (
    <button type="button" className="pub-btn" onClick={() => {setOpen(true); setError("");}}>
      <FolderPlus size={16}/> Yeni klasör
    </button>
  );
}

export default function FolderPicker({value, change}: {value: string; change: (id: string) => void}) {
  const [folders, setFolders] = useState<QrFolder[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchFolders().then(list => { if (alive) setFolders(list); }).catch(() => setFailed(true));
    return () => {alive = false;};
  }, []);
  return <div className="lib-tools">
    <label>Klasör
      <select value={value} onChange={e => change(e.target.value)}>
        <option value="">Klasörsüz</option>
        {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
      </select>
    </label>
    <NewFolder onCreate={folder => { setFolders(list => [folder, ...list]); change(folder.id); }}/>
    {failed && <p role="alert">Mevcut klasörler yüklenemedi.</p>}
  </div>;
}
