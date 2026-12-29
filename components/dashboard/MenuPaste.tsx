"use client";

import { useRef, useState } from "react";
import { ClipboardList } from "lucide-react";
import type { MenuCategory, MenuItem } from "@/lib/menu";
import { pastedItems } from "@/lib/menu-entry";

export default function MenuPaste({ group, currency, append }: {
  group: MenuCategory;
  currency: string;
  append: (items: MenuItem[]) => void;
}) {
  const [value, setValue] = useState("");
  const box = useRef<HTMLDetailsElement>(null);
  const kept = group.items.filter(item => item.name || item.price || item.description || item.image || item.soldOut);
  const { rows, errors } = pastedItems(value, kept.map(i => i.name), 500 - kept.length, currency);
  const example = "San Sebastian 240\nFıstıklı baklava 210\nÇilekli magnolia 185,50";
  return (
    <details className="pub-paste" ref={box}>
      <summary><ClipboardList size={16} /> Listeyi yapıştır</summary>
      <p>Her satıra ürün adını ve fiyatı yaz. Excel’den iki sütun da yapıştırabilirsin.</p>
      <textarea
        data-unmerged-products={value.trim() ? "true" : undefined}
        aria-label="Ürün ve fiyat listesi"
        rows={4}
        maxLength={80000}
        placeholder={example}
        value={value}
        onChange={e => setValue(e.target.value)}
      />
      {errors.length > 0 && <div role="alert">
        {errors.slice(0, 3).map(error => <p key={error}>{error}</p>)}
        {errors.length > 3 && <p>Hatalı satır sayısı · {errors.length}</p>}
      </div>}
      {!errors.length && rows.length > 0 && (
        <ul aria-label="Eklenecek ürünler">
          {rows.map(row => <li key={row.name}><span>{row.name}</span><b>{row.price} {currency}</b></li>)}
        </ul>
      )}
      <div className="pub-actions">
        {!value && <button type="button" className="pub-btn" onClick={() => setValue(example)}>Örnekle dene</button>}
        {!!value && <button type="button" className="pub-btn" onClick={() => setValue("")}>Listeyi temizle</button>}
        <button type="button" className="pub-btn ink" disabled={!rows.length || !!errors.length}
          onClick={() => {
            append([...kept, ...rows.map(row => ({ ...row, id: crypto.randomUUID() }))]);
            setValue("");
            if (box.current) box.current.open = false;
          }}>
          {rows.length && !errors.length ? rows.length + " ürün ekle" : "Kategoriye ekle"}
        </button>
      </div>
    </details>
  );
}
