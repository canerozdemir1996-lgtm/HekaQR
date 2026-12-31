"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { bakeryMenu } from "@/lib/bakery-menu";
import { menuPhoto, preparePhoto, publishPhotos } from "@/lib/menu-photo";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { createQrCode, updateQrCode, type QrCode } from "@/lib/supabase";
import { EMPTY_MENU_DATA, type MenuCategory, type MenuData, type MenuItem } from "@/lib/menu";
import { webAddress } from "@/lib/instant-code";
import MenuSheet from "@/components/MenuSheet";
import FolderPicker from "./FolderPicker";
import MenuPaste from "./MenuPaste";
import MenuFileControl from "./MenuFile";
import { priceNumber } from "@/lib/menu-pricing";
import { withNextParam } from "@/lib/auth-redirect";
import { getPublicAppOrigin } from "@/lib/publicOrigin";

const draftKey = "qrpublish.menu.draft.v1";
const blank = (): MenuData => ({
  ...EMPTY_MENU_DATA,
  presentation: "sheet",
  restaurantName: "",
  ordersEnabled: false,
  currency: "₺",
  categories: [{ id: "first", name: "", items: [{ id: "first-item", name: "", price: "" }] }],
});
const newItem = (): MenuItem => ({ id: crypto.randomUUID(), name: "", price: "" });

export default function QrEditor({
  mode,
  editing,
  initialUrl = "",
  linkDraft = false,
  guest = false,
  demo = false,
  resume = false,
  onMenuSave,
  initialMenu,
}: {
  mode: "menu" | "url";
  editing?: QrCode;
  initialUrl?: string;
  linkDraft?: boolean;
  guest?: boolean;
  demo?: boolean;
  resume?: boolean;
  initialMenu?: MenuData;
  onMenuSave?: (menu: MenuData) => Promise<void>;
}) {
  const router = useRouter();
  const isMenu = mode === "menu";
  const [fixed, setFixed] = useState(linkDraft && !isMenu && !editing);
  const [folder, setFolder] = useState("");
  const [design, setDesign] = useState<Record<string, unknown>>();
  useEffect(() => {
    if (linkDraft && !isMenu && !editing) {
      try {
        const raw = sessionStorage.getItem("qrpublish.link");
        sessionStorage.removeItem("qrpublish.link");
        if (!raw) return;
        const {url:link, color, round, time} = JSON.parse(raw);
        if (Date.now() - time < 1800000 && typeof link === "string" && webAddress(link)) {
          setUrl(link);
          setTitle(new URL(link).hostname);
          if (/^#[0-9a-f]{6}$/i.test(color)) setDesign({dotType:round ? "dots" : "square",dotColor:color});
        }
      } catch { /* The form accepts manual entry. */ }
    }
  }, [linkDraft, isMenu, editing]);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [url, setUrl] = useState(editing?.target_url ?? initialUrl);
  const [menu, setMenu] = useState<MenuData>(() => {
    const current = initialMenu ?? (editing?.dynamic_content as MenuData | undefined);
    return current?.categories ? { ...current, orders: undefined } : blank();
  });
  const [folded, setFolded] = useState(() => new Set(
    menu.categories.flatMap(c => c.items.filter(i => i.name && priceNumber(i.price) !== null).map(i => i.id))
  ));
  function foldProducts(ids: string[], collapse: boolean) {
    setFolded(old => {
      const next = new Set(old);
      for (const id of ids) collapse ? next.add(id) : next.delete(id);
      return next;
    });
  }
  const [previewTime] = useState(() => new Date());
  const [busy, setBusy] = useState(false);
  const [uploads] = useState(() => new Map<string, string>());
  const [processing, setProcessing] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isMenu || editing || (!guest && !resume)) return;
    const frame = requestAnimationFrame(() => {
      try {
        const stored = sessionStorage.getItem(draftKey);
        if (stored) {
          const draft = JSON.parse(stored);
          if (!Array.isArray(draft?.categories)) throw new Error("Invalid draft");
          setMenu(draft);
        }
      } catch {
        setError("Bu sekmedeki taslak açılamadı.");
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [isMenu, editing, guest, resume]);

  function patch(values: Partial<MenuData>) {
    setMenu((old) => ({ ...old, ...values }));
  }
  function category(id: string, values: Partial<MenuCategory>) {
    patch({ categories: menu.categories.map((c) => (c.id === id ? { ...c, ...values } : c)) });
  }
  function item(group: MenuCategory, id: string, values: Partial<MenuItem>) {
    category(group.id, { items: group.items.map((i) => (i.id === id ? { ...i, ...values } : i)) });
  }
  async function choosePhoto(file: File, id: string) {
    setProcessing(id);
    setError("");
    try {
      const image = await preparePhoto(file);
      setMenu((old) => ({
        ...old,
        categories: old.categories.map((c) => ({
          ...c,
          items: c.items.map((product) => (product.id === id ? { ...product, image } : product)),
        })),
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Görsel hazırlanamadı.");
    } finally {
      setProcessing("");
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || processing) return;
    setError("");
    const pending = event.currentTarget.querySelector<HTMLTextAreaElement>("[data-unmerged-products]");
    if (pending) {
      const box = pending.closest("details");
      if (box) box.open = true;
      pending.focus();
      return setError("Yapıştırdığın listeyi kategoriye ekle veya listeyi temizle.");
    }
    const name = (isMenu ? menu.restaurantName : title).trim();
    if (!name) return setError("Bir ad gir.");
    if (!isMenu && !webAddress(url)) return setError("Geçerli bir web adresi gir.");
    if (fixed && new TextEncoder().encode(webAddress(url)).length > 2000)
      return setError("Adres statik koda sığmıyor. Kısalt veya dinamik QR seç.");
    if (
      isMenu &&
      (!menu.categories.length ||
        menu.categories.some(
          (c) =>
            !c.name.trim() ||
            !c.items.length ||
            c.items.some((i) => !i.name.trim() || priceNumber(i.price) === null),
        ))
    ) {
      setFolded(new Set());
      return setError("Her kategoriye bir ad ve fiyatı olan en az bir ürün ekle.");
    }
    if (guest) {
      try {
        sessionStorage.setItem(draftKey, JSON.stringify(menu));
      } catch {
        return setError(
          "Taslak kaydedilemedi. Daha az görsel deneyin veya tarayıcıda site verilerine izin verin.",
        );
      }
      router.push(withNextParam("/login", "/dashboard/qrcodes/new?type=menu&draft=1"));
      return;
    }
    setBusy(true);
    try {
      const ready = isMenu && !demo ? await publishPhotos(menu, uploads) : menu;
      if (onMenuSave) {
        await onMenuSave(ready);
        return;
      }
      const slug = editing?.short_slug ?? crypto.randomUUID().replaceAll("-", "").slice(0, 12);
      const fields = isMenu
        ? { title: name, dynamic_content: ready }
        : { title: name, target_url: webAddress(url) };
      const record = editing
        ? await updateQrCode(editing.id, fields)
        : await createQrCode({
            short_slug: slug,
            target_url: getPublicAppOrigin() + "/menu/" + slug,
            qr_type: mode,
            qr_mode: fixed ? "static" : "dynamic",
            is_dynamic: !fixed,
            folder_id: folder || null,
            qr_design: design,
            ...fields,
          });
      if (resume) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          /* storage disabled */
        }
      }
      router.replace(isMenu ? "/dashboard/isletme?id=" + record.id + "&tab=tables" : "/dashboard?codes=1");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kaydedilemedi. Tekrar dene.");
      setBusy(false);
    }
  }

  return (
    <div className="pub-editor">
      {!guest && !onMenuSave && (
        <Link href="/dashboard?codes=1" className="pub-dynamic">
          <ArrowLeft size={16} /> Kodlarıma dön
        </Link>
      )}
      {!onMenuSave && (
        <>
          <h1>
            {isMenu ? "QR menü" : editing ? "Dinamik QR" : "QR kod"} {editing ? "düzenle" : "oluştur"}
            <span>.</span>
          </h1>
          <p className="pub-intro">
            {isMenu
              ? "Menü değiştiğinde aynı QR kodu kullanmaya devam et."
              : fixed ? "Hedef doğrudan QR içine yazılır. Sonradan değişmez ve tarama verisi tutulmaz."
              : "Kodu yeniden bastırmadan hedef bağlantıyı değiştirebilir, taramaları takip edebilirsin."}
            {guest && isMenu && (<>{" "}<Link className="underline underline-offset-4" href="/demo/telefon" target="_blank" rel="noopener noreferrer">Telefondan siparişi dene ↗</Link></>)}
          </p>
        </>
      )}
      <div className={isMenu ? "pub-columns" : "max-w-xl"}>
        <form className="pub-form" onSubmit={save}>
          {isMenu && !guest && <MenuFileControl menu={menu} disabled={busy || !!processing}
            apply={catalog=>{
              setMenu(old=>({...old,...catalog, subtitle:catalog.subtitle ?? "",
                tableCount:catalog.tableCount ?? 10, ordersEnabled:catalog.ordersEnabled!==false,
                discounts:catalog.discounts ?? [], orders:undefined}));
              setFolded(new Set(catalog.categories.flatMap(group=>group.items.map(row=>row.id))));
              setError("");
            }}/>}

          {isMenu ? (
            <>
              {!editing &&
                !initialMenu &&
                !menu.restaurantName &&
                !menu.subtitle &&
                menu.categories.length === 1 &&
                !menu.categories[0].name &&
                menu.categories[0].items.length === 1 &&
                !menu.categories[0].items.some((p) => p.name || p.price || p.image || p.description) && (
                  <button type="button" className="pub-sample" onClick={() => setMenu(bakeryMenu())}>
                    <Image unoptimized src="/patisserie/san-sebastian.webp" width={50} height={50} alt="" />
                    <span>
                      Tatlıcı örneğini kullan<small>6 görselli ürün · 8 masa · Sipariş açık</small>
                    </span>
                    <ArrowRight size={19} />
                  </button>
                )}
              <label>
                İşletme adı
                <input
                  required
                  maxLength={120}
                    placeholder="Örn. Dilim Pastanesi"
                  value={menu.restaurantName}
                  onChange={(e) => patch({ restaurantName: e.target.value })}
                />
              </label>
              <div className="pub-pair">
                <label>
                  Kısa açıklama
                  <input
                    maxLength={180}
                    placeholder="Örn. Günlük tatlılar ve taze kahve"
                    value={menu.subtitle ?? ""}
                    onChange={(e) => patch({ subtitle: e.target.value })}
                  />
                </label>
                <label>
                  Para birimi
                  <select value={menu.currency} onChange={(e) => patch({ currency: e.target.value })}>
                    {Array.from(new Set([menu.currency, "₺", "€", "$"])).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              {!onMenuSave && (
                <fieldset className="pub-group">
                  <label>
                    Masa sayısı
                    <input
                      type="number"
                      min="1"
                      max="999"
                      required
                      value={menu.tableCount || ""}
                      onChange={(e) => patch({ tableCount: Number(e.target.value) })}
                    />
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <input
                      style={{ width: 20, height: 20 }}
                      type="checkbox"
                      checked={menu.ordersEnabled !== false}
                      onChange={(e) => patch({ ordersEnabled: e.target.checked })}
                    />
                    Masadan sipariş al
                  </label>
                </fieldset>
              )}
              {menu.categories.map((group, index) => (
                <fieldset key={group.id} className="pub-group">
                  <div className="pub-line">
                    <label>
                      Kategori {index + 1}
                      <input
                        required
                        placeholder={index === 0 ? "Örn. Tatlılar" : "Örn. İçecekler"}
                        value={group.name}
                        maxLength={80}
                        onChange={(e) => category(group.id, { name: e.target.value })}
                      />
                    </label>
                    {menu.categories.length > 1 && (
                      <button
                        type="button"
                        className="pub-tool"
                        aria-label="Kategoriyi kaldır"
                        onClick={() => {
                          if (window.confirm("Kategori ve içindeki ürünler kaldırılsın mı?"))
                            patch({ categories: menu.categories.filter((c) => c.id !== group.id) });
                        }}
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </div>
                  <MenuPaste group={group} currency={menu.currency} append={items => category(group.id, { items })} />
                  {group.items.length > 1 && <button type="button" className="compact-link"
                    onClick={() => foldProducts(group.items.map(i=>i.id), !group.items.some(i=>folded.has(i.id)))}>
                    {group.items.length} ürün · {group.items.some(i=>folded.has(i.id)) ? "Tümünü aç" : "Tümünü daralt"}
                  </button>}
                  {group.items.map((row, n) => (
                    <div key={row.id} className={folded.has(row.id) ? "pub-product folded" : "pub-product"}>
                      {folded.has(row.id) ? <button type="button" className="compact-item" onClick={()=>foldProducts([row.id],false)}
                        aria-expanded={false} aria-label={(row.name || "Ürün " + (n+1))+" düzenle"}>
                        {menuPhoto(row.image)
                          ? <Image unoptimized alt="" width={48} height={48} src={menuPhoto(row.image)!} referrerPolicy="no-referrer"/>
                          : <i>{n+1}</i>}
                        <strong>{row.name || "Yeni ürün"}</strong>
                        <span>{row.price} {menu.currency}</span>
                        <span>Düzenle</span>
                      </button> : <>
                      <button type="button" className="compact-link" aria-expanded={true} onClick={()=>foldProducts([row.id],true)}>Daralt</button>
                      <div className="pub-line">
                        <label>
                          Ürün {n + 1}
                          <input
                            required
                            placeholder="Örn. San Sebastian"
                            maxLength={120}
                            value={row.name}
                            onChange={(e) => item(group, row.id, { name: e.target.value })}
                          />
                        </label>
                        <label>
                          Fiyat ({menu.currency})
                          <input
                            required
                            inputMode="decimal"
                            maxLength={15}
                            placeholder="185,50"
                            value={row.price ?? ""}
                            onChange={(e) => item(group, row.id, { price: e.target.value })}
                          />
                        </label>
                        {group.items.length > 1 && (
                          <button
                            type="button"
                            className="pub-tool"
                            aria-label="Ürünü kaldır"
                            onClick={() =>
                              category(group.id, { items: group.items.filter((i) => i.id !== row.id) })
                            }
                          >
                            <Trash2 size={17} />
                          </button>
                        )}
                      </div>
                      <input
                        aria-label="Ürün açıklaması"
                        placeholder="Örn. Çikolata soslu, tek dilim"
                        maxLength={500}
                        value={row.description ?? ""}
                        onChange={(e) => item(group, row.id, { description: e.target.value })}
                      />
                      <div className="pub-item-photo">
                        {menuPhoto(row.image) && (
                          <Image
                            unoptimized
                            width={48}
                            height={48}
                            src={menuPhoto(row.image)!}
                            alt={row.name}
                            referrerPolicy="no-referrer"
                          />
                        )}
                        <label>
                          {processing === row.id
                            ? "Hazırlanıyor…"
                            : row.image
                              ? "Görseli değiştir"
                              : "Görsel ekle"}
                          <input
                            type="file"
                            disabled={!!processing || busy}
                            aria-label={(row.name || "Ürün " + (n + 1)) + " görseli"}
                            accept="image/jpeg,image/png,image/webp,image/avif"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) void choosePhoto(file, row.id);
                            }}
                          />
                        </label>
                        {row.image && (
                          <button
                            type="button"
                            disabled={!!processing || busy}
                            onClick={() => item(group, row.id, { image: undefined })}
                          >
                            Görseli kaldır
                          </button>
                        )}
                      </div>
                      </>}
                      <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <input
                          style={{ width: 18, height: 18 }}
                          type="checkbox"
                          checked={!!row.soldOut}
                          onChange={(e) => item(group, row.id, { soldOut: e.target.checked })}
                        />
                        Bugün tükendi
                      </label>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="pub-btn"
                    onClick={() => category(group.id, { items: [...group.items, newItem()] })}
                  >
                    <Plus size={16} />
                    Ürün ekle
                  </button>
                </fieldset>
              ))}
              <button
                type="button"
                className="pub-btn"
                onClick={() =>
                  patch({
                    categories: [
                      ...menu.categories,
                      { id: crypto.randomUUID(), name: "", items: [newItem()] },
                    ],
                  })
                }
              >
                <Plus size={16} />
                Kategori ekle
              </button>
            </>
          ) : (
            <>
              {!editing && <div className="pub-tabs">
                <button type="button" aria-pressed={!fixed} onClick={()=>setFixed(false)}>Dinamik</button>
                <button type="button" aria-pressed={fixed} onClick={()=>setFixed(true)}>Statik</button>
              </div>}
              <label>
                Kod adı
                <input
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Örn. Vitrin afişi"
                />
              </label>
              <label>
                Web adresi
                <input
                  required
                  value={url}
                  maxLength={2000}
                  inputMode="url"
                  placeholder="https://ornek.com"
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
            </>
          )}
          {!guest && !editing && !onMenuSave && <FolderPicker value={folder} change={setFolder}/>}
          {error && (
            <p className="pub-error" role="alert">
              {error}
            </p>
          )}
          <button className="pub-btn ink" disabled={busy || !!processing} type="submit">
            {busy
              ? "Kaydediliyor…"
              : guest
                ? "Giriş yap ve devam et"
                : editing || onMenuSave
                  ? "Değişiklikleri kaydet"
                  : fixed ? "QR kodu kaydet" : "QR kodu yayınla"}
            <ArrowRight size={17} />
          </button>
          {guest && <p>Taslağın bu sekmede saklanır. Yayınlamak için hesabına giriş yap.</p>}
          {!onMenuSave && editing && isMenu && (
            <Link
              className="underline"
              href={
                "/dashboard/qrcodes/tables?" +
                new URLSearchParams({
                  slug: editing.short_slug,
                  title: editing.title,
                  count: String(menu.tableCount || 1),
                })
              }
            >
              Masa kodlarını yazdır
            </Link>
          )}
          {!onMenuSave && editing && (
            <Link href={`/dashboard/qrcodes/${editing.id}/edit?advanced=1`} className="underline">
              Gelişmiş tasarım ve görseller
            </Link>
          )}
        </form>
        {isMenu && (
          <aside className="pub-proof" aria-label="Menü taslağı">
            <MenuSheet menu={menu} now={previewTime} preview />
          </aside>
        )}
      </div>
    </div>
  );
}
