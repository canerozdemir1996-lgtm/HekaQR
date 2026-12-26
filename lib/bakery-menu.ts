import type { MenuData } from "./menu";

export function bakeryMenu(): MenuData {
  return {
    kind: "menu",
    presentation: "sheet",
    restaurantName: "Dilim Pastanesi",
    subtitle: "Günlük tatlılar ve taze kahve",
    currency: "₺",
    theme: "classic",
    tableCount: 8,
    ordersEnabled: true,
    categories: [
      {
        id: "cake",
        name: "Tatlılar",
        items: [
          {
            id: "b",
            image: "/patisserie/san-sebastian.webp",
            name: "San Sebastian",
            price: "240",
            description: "Belçika çikolatası eşliğinde",
          },
          {
            id: "a",
            image: "/patisserie/baklava.webp",
            name: "Fıstıklı baklava",
            price: "210",
            description: "Dört dilim, kaymak ile",
          },
          { id: "c", image: "/patisserie/magnolia.webp", name: "Çilekli magnolia", price: "185" },
        ],
      },
      {
        id: "coffee",
        name: "İçecekler",
        items: [
          { id: "d", image: "/patisserie/turk-kahvesi.webp", name: "Türk kahvesi", price: "90" },
          { id: "e", image: "/patisserie/cay.webp", name: "Çay", price: "40" },
          { id: "f", image: "/patisserie/limonata.webp", name: "Limonata", price: "110" },
        ],
      },
    ],
  };
}
