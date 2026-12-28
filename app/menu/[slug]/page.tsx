import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import type { MenuCategory, MenuData, MenuDiscount, MenuItem } from "@/lib/menu";
import PublicLocaleToggle from "@/components/public/PublicLocaleToggle";
import { menuCopy } from "@/lib/public-copy";
import { resolveRequestPublicLocale } from "@/lib/public-locale-server";
import { menuAccess } from "@/lib/server/menu-access";
import { menuForGuest, menuPrice } from "@/lib/menu-pricing";
import { cache } from "react";
import { normalizeSlug } from "@/lib/slug";
import { MenuOrderWidget } from "./MenuOrderWidget";
import HorizontalScroller from "@/components/HorizontalScroller";
import { verifiedTable } from "@/lib/server/table-code";
import MenuSheet from "@/components/MenuSheet";
import { MenuImage } from "@/components/MenuImage";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

function getPublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase environment variables are missing.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const getMenu = cache(async (slug: string) => {
  const sb = getPublicClient();
  const { data } = await sb
    .from("qr_codes")
    .select("id,title,short_slug,is_active,qr_type,dynamic_content,user_id,password,expires_at")
    .is("deleted_at", null)
    .eq("short_slug", slug.toLowerCase())
    .maybeSingle();
  if (!data || data.dynamic_content?.kind !== "menu") return null;
  const access = await menuAccess(data, (await headers()).get("host"), await cookies());
  return { id:data.id, slug: String(data.short_slug), access, menu: data.dynamic_content as MenuData };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const qr = await getMenu(slug);
  const menu = qr?.access === "allowed" ? qr.menu : null;
  return { title: menu?.restaurantName ? `${menu.restaurantName} Menü` : "Menü" };
}

function themeClasses(theme: MenuData["theme"], template: MenuData["template"]) {
  if (theme === "dark") {
    return {
      page: "bg-slate-950 text-slate-100",
      panel: "border-white/10 bg-white/[0.04]",
      softPanel: "border-white/10 bg-slate-900",
      muted: "text-slate-400",
      chip: "bg-white/10 text-slate-200",
      nav: "bg-slate-950/85 border-white/10",
      accent: template === "premium" ? "text-amber-300" : "text-teal-300",
    };
  }
  return {
    page: "bg-slate-50 text-slate-950",
    panel: "border-slate-200 bg-white",
    softPanel: "border-slate-200 bg-white",
    muted: "text-slate-500",
    chip: "bg-slate-100 text-slate-700",
    nav: "bg-slate-50/90 border-slate-200",
    accent: "text-teal-700",
  };
}

function slugify(value: string) {
  return normalizeSlug(value, { fallback: "kategori" });
}

function getLogoMode(menu: MenuData) {
  return menu.logoMode ?? "small-left";
}

function getCategoryNavStyle(menu: MenuData, template: MenuData["template"]) {
  const style = menu.categoryNavStyle;
  if (style === "hidden" || style === "text" || style === "image" || style === "image-text") return style;
  if (style === "round") return "image-text";
  if (style === "chips" || style === "pills" || style === "compact") return "text";
  return template === "catalog" ? "image-text" : "text";
}

function getCategoryImageShape(menu: MenuData) {
  return menu.categoryImageShape ?? "circle";
}

function getCategoryBarSize(menu: MenuData) {
  return menu.categoryBarSize ?? "md";
}

function getProductLayout(menu: MenuData, template: MenuData["template"]) {
  return menu.productLayout ?? (template === "premium" ? "image-top" : "image-left");
}

function discountLabel(discount: MenuDiscount, locale: "tr" | "en") {
  return discount.type === "percent" ? `%${discount.value}` : locale === "tr" ? `${discount.value} indirim` : `${discount.value} off`;
}

function ItemCard({
  category,
  item,
  menu,
  theme,
  compact,
  now,
  layout,
  locale,
}: {
  category: MenuCategory;
  item: MenuItem;
  menu: MenuData;
  theme: ReturnType<typeof themeClasses>;
  compact?: boolean;
  now: Date;
  layout: NonNullable<MenuData["productLayout"]>;
  locale: "tr" | "en";
}) {
  const text = menuCopy[locale];
  const { price, discount } = menuPrice(menu, category, item, now);
  const nextPrice = discount ? price : null;
  const hasMedia = Boolean(item.image);
  const visibleInfo = menu.visibleProductInfo ?? {};

  const topImage = layout === "image-top";
  const rightImage = layout === "image-right";
  const roundImage = layout === "image-round";
  const sideImage = layout === "image-left" || layout === "image-right" || layout === "image-round";
  const media = hasMedia ? (
    <MenuImage
      src={item.image}
      alt={item.name}
      variant={topImage ? "product-wide" : roundImage ? "product-round" : "product-side"}
      className={topImage ? "max-h-52" : "h-full min-h-28"}
    />
  ) : null;

  return (
    <article className={`overflow-hidden rounded-2xl border shadow-sm ${theme.panel} ${sideImage && hasMedia ? `grid ${rightImage ? "grid-cols-[1fr_112px]" : "grid-cols-[112px_1fr]"}` : ""}`}>
      {hasMedia && !rightImage && media}
      <div className={compact ? "p-3" : "p-4"}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className={`${compact ? "text-sm" : "text-base"} font-semibold`}>{item.name}</h3>
            {visibleInfo.description !== false && item.description && <p className={`mt-1 text-sm leading-relaxed ${theme.muted}`}>{item.description}</p>}
          </div>
          {visibleInfo.price !== false && item.price && (
            <div className="shrink-0 text-right">
              {nextPrice !== null && <p className="text-xs font-bold text-slate-400 line-through">{item.price} {menu.currency}</p>}
              <p className={`text-base font-black ${nextPrice !== null ? theme.accent : ""}`}>{nextPrice ?? item.price} {menu.currency}</p>
            </div>
          )}
        </div>
        {discount && (
          <span className="mt-3 inline-flex rounded-lg bg-rose-100 px-2.5 py-1 text-xs font-black text-rose-700">
            {discount.name || text.discountFallback} · {discountLabel(discount, locale)}
          </span>
        )}
        {item.soldOut && <p>Bugün tükendi</p>}
        {!item.soldOut && menu.ordersEnabled !== false && price !== null && <button
          type="button"
          data-menu-add={item.id}
          className="mt-3 inline-flex rounded-xl bg-[#213c32] px-4 py-3 text-sm font-semibold text-white shadow-sm"
        >
          {text.addToCart}
        </button>}
        {((visibleInfo.calories !== false && item.calories) || (visibleInfo.protein !== false && item.protein) || item.carbs || item.fat || item.allergens || (visibleInfo.preparationTime !== false && item.preparationTime) || (visibleInfo.spicyLevel !== false && item.spicyLevel) || (visibleInfo.vegan !== false && item.vegan) || (visibleInfo.vegetarian !== false && item.vegetarian) || (visibleInfo.glutenFree !== false && item.glutenFree) || (visibleInfo.isNew !== false && item.isNew) || (visibleInfo.popular !== false && item.popular) || (visibleInfo.chefRecommended !== false && item.chefRecommended)) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {visibleInfo.calories !== false && item.calories && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>{item.calories} kcal</span>}
            {visibleInfo.protein !== false && item.protein && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>{text.protein} {item.protein}</span>}
            {item.carbs && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>{text.carbs} {item.carbs}</span>}
            {item.fat && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>{text.fat} {item.fat}</span>}
            {visibleInfo.preparationTime !== false && item.preparationTime && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>Hazırlanma {item.preparationTime} dk</span>}
            {visibleInfo.spicyLevel !== false && item.spicyLevel && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>Acılık {item.spicyLevel}</span>}
            {visibleInfo.vegan !== false && item.vegan && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>Vegan</span>}
            {visibleInfo.vegetarian !== false && item.vegetarian && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>Vejetaryen</span>}
            {visibleInfo.glutenFree !== false && item.glutenFree && <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${theme.chip}`}>Glutensiz</span>}
            {visibleInfo.isNew !== false && item.isNew && <span className="rounded-lg bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800">Yeni</span>}
            {visibleInfo.popular !== false && item.popular && <span className="rounded-lg bg-fuchsia-100 px-2.5 py-1 text-xs font-bold text-fuchsia-800">Popüler</span>}
            {visibleInfo.chefRecommended !== false && item.chefRecommended && <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">Şef Tavsiyesi</span>}
            {item.allergens && <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">{text.allergens}: {item.allergens}</span>}
          </div>
        )}
      </div>
      {hasMedia && rightImage && media}
    </article>
  );
}

export default async function MenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ table?: string; lang?: string; seat?:string }>;
}) {
  const { slug } = await params;
  const query = searchParams ? await searchParams : {};
  const locale = await resolveRequestPublicLocale(query?.lang);
  const qr = await getMenu(slug);
  if (!qr || qr.access === "missing") notFound();
  if (qr.access === "protected") redirect("/protected/" + encodeURIComponent(qr.slug));
  if (qr.access !== "allowed") redirect("/" + qr.access);
  const tableParam=verifiedTable(qr.id,Number(query.table),qr.menu.tableCount||10,query.seat);
  const menu = {...qr.menu, ordersEnabled:qr.menu.ordersEnabled!==false && !!tableParam};
  const now = new Date();
  const cart=menu.ordersEnabled && <MenuOrderWidget slug={qr.slug} seat={query.seat!} menu={menuForGuest(menu,now)} initialTable={tableParam} locale={locale}/>;
  if (menu.presentation === "sheet") {
    return (
      <main lang={locale} className="sheet-page">
        <article className="pub-proof">
          {qr.menu.ordersEnabled!==false && !tableParam && <p className="dessert-discount">{locale==="en"?"Scan the QR on your table to order.":"Sipariş vermek için masanızdaki QR kodu okutun."}</p>}
          <MenuSheet menu={menu} now={now} locale={locale} table={tableParam} />
        </article>
        {cart}
      </main>
    );
  }
  const template = menu.template ?? "hero";
  const logoMode = getLogoMode(menu);
  const navStyle = getCategoryNavStyle(menu, template);
  const categoryImageShape = getCategoryImageShape(menu);
  const categoryBarSize = getCategoryBarSize(menu);
  const productLayout = getProductLayout(menu, template);
  const theme = themeClasses(menu.theme || "classic", template);
  const categories = menu.categories.filter(category => category.name?.trim());
  const showLogo = Boolean(menu.logo && logoMode !== "hidden");
  const customBg = menu.theme !== "dark" && /^#([0-9a-f]{3}){1,2}$/i.test(menu.backgroundColor || "") ? menu.backgroundColor : undefined;

  return (
    <main lang={locale} className={`min-h-screen ${theme.page}`} style={customBg ? { backgroundColor: customBg } : undefined}>
      <section className={`mx-auto min-h-screen w-full ${template === "premium" ? "max-w-5xl" : "max-w-3xl"}`}>
        <header className={`relative overflow-hidden ${template === "compact" ? "rounded-b-3xl" : ""}`}>
          <div className="absolute left-4 top-4 z-20">
            <PublicLocaleToggle initialLocale={locale} className="pointer-events-auto [&_button]:min-w-[46px]" />
          </div>
          <div className={`${template === "compact" ? "h-40" : logoMode === "center-large" ? "h-80" : "h-64"} bg-slate-900`}>
            {menu.coverImage ? (
              <MenuImage src={menu.coverImage} alt="" variant="cover" priority />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#213c32]" />
            )}
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          {showLogo && logoMode === "floating" && (
            <MenuImage
              src={menu.logo}
              alt=""
              variant="logo"
              className="absolute right-5 top-5 z-10 h-20 w-20 rounded-3xl border-[3px] border-white/70 shadow-2xl"
              sizes="80px"
              priority
            />
          )}
          <div className={`absolute bottom-0 left-0 right-0 p-6 ${logoMode === "center-large" ? "text-center" : ""}`}>
            {showLogo && logoMode !== "floating" && (
              <MenuImage
                src={menu.logo}
                alt=""
                variant="logo"
                className={`${logoMode === "center-large" ? "mx-auto h-28 w-28 rounded-[2rem]" : "h-16 w-16 rounded-2xl"} mb-4`}
                sizes={logoMode === "center-large" ? "112px" : "64px"}
                priority
              />
            )}
            <h1 className="text-4xl font-serif italic tracking-tight text-white">{menu.restaurantName}</h1>
            {menu.subtitle && <p className="mt-2 text-sm font-semibold text-white/75">{menu.subtitle}</p>}
          </div>
        </header>

        {categories.length > 1 && navStyle !== "hidden" && (
          <nav className={`sticky top-0 z-20 border-b px-4 py-3 backdrop-blur-xl ${theme.nav}`}>
            <HorizontalScroller
              showArrows
              scrollPadding="sm"
              contentClassName={`${navStyle === "text" ? "gap-2" : "gap-3"} py-0.5`}
              itemClassName="min-w-0"
              fadeClassName="from-white dark:from-slate-950"
            >
              {categories.map(category => (
                <a
                  key={category.id}
                  href={`#${slugify(category.id)}`}
                  className={`group shrink-0 border border-current/10 font-black transition-colors hover:border-current/30 ${
                    navStyle === "text"
                      ? `${categoryBarSize === "lg" ? "rounded-full px-5 py-3 text-sm" : categoryBarSize === "sm" ? "rounded-full px-3 py-1.5 text-xs" : "rounded-full px-4 py-2 text-sm"}`
                      : `${categoryBarSize === "lg" ? "w-24" : categoryBarSize === "sm" ? "w-16" : "w-20"} flex flex-col items-center gap-1.5 rounded-2xl px-1.5 py-2 text-center text-[11px]`
                  }`}
                >
                  {(navStyle === "image" || navStyle === "image-text") && (
                    <MenuImage
                      src={category.image}
                      alt=""
                      variant="category-chip"
                      className={`${categoryBarSize === "lg" ? "h-16 w-16" : categoryBarSize === "sm" ? "h-10 w-10" : "h-12 w-12"} ${
                        categoryImageShape === "circle"
                          ? "rounded-full"
                          : categoryImageShape === "square"
                            ? "rounded-xl"
                            : "rounded-2xl"
                      }`}
                    />
                  )}
                  {navStyle !== "image" && <span className="block max-w-full truncate leading-tight">{category.name}</span>}
                </a>
              ))}
            </HorizontalScroller>
          </nav>
        )}

        <div className={`space-y-8 px-4 py-6 sm:px-6 ${template === "premium" ? "lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0" : ""}`}>
          {categories.map((category) => (
            <section key={category.id} id={slugify(category.id)} className="scroll-mt-20 space-y-3">
              <div className={`flex items-center gap-3 ${template === "catalog" && category.image ? `rounded-2xl border p-3 ${theme.softPanel}` : ""}`}>
                {template !== "compact" && category.image && (
                  <MenuImage src={category.image} alt="" variant="category-icon" />
                )}
                <h2 className="text-2xl font-serif tracking-tight">{category.name}</h2>
              </div>
              <div className={template === "premium" ? "grid gap-3" : "space-y-3"}>
                {category.items.filter((item) => item.name?.trim()).map((item) => (
                  <ItemCard
                    key={item.id}
                    category={category}
                    item={item}
                    menu={menu}
                    now={now}
                    theme={theme}
                    compact={template === "compact"}
                    layout={productLayout}
                    locale={locale}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>
      {cart}
    </main>
  );
}
