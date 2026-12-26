import React from "react";
import Image from "next/image";
import { menuPhoto } from "@/lib/menu-photo";
import type { MenuData } from "@/lib/menu";
import { menuPrice } from "@/lib/menu-pricing";

type Props = {
  menu: MenuData;
  now: Date;
  preview?: boolean;
  table?: number;
  locale?: "tr" | "en";
};

export default function MenuSheet({ menu, now, table, preview = false, locale = "tr" }: Props) {
  const Title = preview ? "h2" : "h1";
  const Category = preview ? "h3" : "h2";
  const label = locale === "en" ? "Menu" : "Menü";
  const formatter = new Intl.NumberFormat(locale === "en" ? "en-US" : "tr-TR", {
    maximumFractionDigits: 2,
  });
  return (
    <>
      <small>
        {preview
          ? "MENÜ TASLAĞI"
          : table
            ? (locale === "en" ? "TABLE " : "MASA ") + table
            : label.toLocaleUpperCase(locale)}
      </small>
      <Title className="sheet-title">{menu.restaurantName || "İşletme adı"}</Title>
      {menu.subtitle && <p>{menu.subtitle}</p>}
      {menu.categories.length > 1 && (
        <nav aria-label={locale === "en" ? "Categories" : "Kategoriler"}>
          {menu.categories.map((group, i) => (
            <a key={group.id} href={"#category-" + i}>
              {group.name || "Kategori"}
            </a>
          ))}
        </nav>
      )}
      {menu.categories.map((group, i) => (
        <section key={group.id} id={"category-" + i}>
          <Category className="sheet-section">{group.name || "Kategori"}</Category>
          {group.items.map((row) => {
            const { price, discount } = menuPrice(menu, group, row, now);
            const photo = menuPhoto(row.image);
            return (
              <article key={row.id} className={photo ? "sheet-product with-photo" : "sheet-product"}>
                {photo && (
                  <Image
                    unoptimized
                    src={photo}
                    width={120}
                    height={120}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    alt={row.name}
                  />
                )}
                <div>
                  <strong>{row.name || "Ürün adı"}</strong>
                  {menu.visibleProductInfo?.price !== false && (
                    <span>
                      {discount && (
                        <del>
                          {row.price} {menu.currency}
                        </del>
                      )}
                      {price == null ? row.price || "—" : formatter.format(price)} {menu.currency}
                    </span>
                  )}
                  {menu.visibleProductInfo?.description !== false && row.description && (
                    <p>{row.description}</p>
                  )}
                  {row.soldOut ? (
                    <p className="dessert-discount">{locale === "en" ? "Sold out" : "Bugün tükendi"}</p>
                  ) : (
                    <>
                      {discount && (
                        <p className="dessert-discount">
                          {discount.name} ·{" "}
                          {discount.type === "percent"
                            ? "%" + discount.value
                            : discount.value + " " + menu.currency}{" "}
                          {locale === "en" ? "off" : "indirim"}
                        </p>
                      )}
                      {!preview && !!table && menu.ordersEnabled && price !== null && (
                        <button
                          type="button"
                          data-menu-add={row.id}
                          className="dessert-add"
                          aria-label={row.name + (locale === "en" ? " add to cart" : " sepete ekle")}
                        >
                          + {locale === "en" ? "Add" : "Ekle"}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ))}
    </>
  );
}
