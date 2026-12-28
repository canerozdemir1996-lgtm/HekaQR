"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Power,
  QrCode as QrIcon,
  Trash2,
  Utensils,
} from "lucide-react";
import { deleteQrCode, fetchQrCodes, toggleActive, type QrCode } from "@/lib/supabase";

export default function Dashboard() {
  const router=useRouter();
  const [rows, setRows] = useState<QrCode[]>();
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    const current = ++version.current;
    try {
      const result = await fetchQrCodes();
      if (current === version.current) {
        if(!new URLSearchParams(location.search).has("codes") && result.length && result.every(r=>r.qr_type==="menu")){router.replace("/dashboard/isletme?id="+result[0].id);return;}
        setRows(result);
        setError("");
      }
    } catch {
      if (current === version.current) setError("Kodlar yüklenemedi. Bağlantını kontrol et.");
    }
  }, [router]);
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
          row.title + " silinsin mi? Bu kodun basılmış bağlantıları da çalışmayı durdurabilir.",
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
  const visible = rows?.filter((row) =>
    (row.title + " " + row.short_slug).toLocaleLowerCase("tr").includes(filter.toLocaleLowerCase("tr")),
  );
  return (
    <section className="pub-library">
      <div className="pub-bar">
        <h1>
          Kodlarım<span>.</span>
        </h1>
        <Link className="pub-btn" href="/dashboard/qrcodes/new?type=menu">
          <Utensils size={17} />
          QR menü
        </Link>
        <Link className="pub-btn ink" href="/dashboard/qrcodes/new">
          <Plus size={18} />
          Dinamik QR
        </Link>
      </div>
      <Link href="/" className="pub-dynamic">
        Statik QR oluştur <ExternalLink size={15} />
      </Link>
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
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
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
        const file = "/api/v1/qrcodes/" + row.id + "/png";
        const link = "/q/" + encodeURIComponent(row.short_slug);
        return (
          <article key={row.id} className="pub-row">
            <Image
              unoptimized
              loading="lazy"
              width={68}
              height={68}
              src={file + "?size=180&v=" + encodeURIComponent(row.updated_at ?? "")}
              alt=""
            />
            <div className="pub-row-main">
              <h2>{row.title}</h2>
              {row.qr_type==="menu" && <Link className="underline" href={"/dashboard/isletme?id="+row.id}>İşletme paneli</Link>}
              <a href={link} target="_blank" rel="noopener noreferrer">
                {link} <ExternalLink size={13} />
              </a>
            </div>
            <div>
              <strong>
                {row.qr_type === "menu" ? "QR menü" : row.qr_type === "url" ? "Bağlantı" : row.qr_type}
              </strong>
              <p>
                {row.is_active ? "Aktif" : "Pasif"} · {row.scan_count} tarama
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
              <button
                className="pub-tool"
                disabled={busy}
                aria-label={row.is_active ? "Pasife al" : "Etkinleştir"}
                onClick={() => change(row)}
              >
                <Power size={17} />
              </button>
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
        <Link href="/dashboard/settings">Ayarlar</Link>
        <Link href="/dashboard/messages">Mesajlar</Link>
        <Link href="/dashboard/reports">Taramalar</Link>
      </div>
    </section>
  );
}
