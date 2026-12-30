import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import "./publish.css";
import "./studio.css";
import ClientProviders from "@/components/ClientProviders";
import iconImage from "@/Icon.webp";
import { BRAND_ASSET_VERSION, LEGACY_THEME_STORAGE_KEYS, THEME_STORAGE_KEY } from "@/lib/brand";

// ── REACT 19 + THREE.JS TYPE FIX ──
// React 19, JSX namespace'ini değiştirdiği için Three.js elementlerini
// global olarak manuel tanımlamamız gerekiyor.
import type { ThreeElements } from "@react-three/fiber";
import { getPublicAppOrigin } from "@/lib/publicOrigin";
declare global {
  namespace React {
    namespace JSX {
      interface IntrinsicElements extends ThreeElements {}
    }
  }
}

const publicAppUrl = getPublicAppOrigin();
const gtmId = process.env.NEXT_PUBLIC_GTM_ID?.trim() || "GTM-WNMWLPCL";

// ── VIEWPORT & MOBİL OPTİMİZASYON ──
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#030712" }
  ],
  colorScheme: "dark light",
};

// ── GELİŞMİŞ SEO & METADATA ──
export const metadata: Metadata = {
  metadataBase: new URL(publicAppUrl),
  manifest: "/manifest.webmanifest",
  title: {
    default: "QR Publish — QR Kodlarınızı Yayınlayın, Yönetin ve Ölçün",
    template: "%s | QR Publish"
  },
  description: "Ücretsiz QR kod oluşturun veya restoranınızın menüsünü tek bir QR kodla yayınlayın.",
  keywords: ["QR Kod", "Dinamik QR", "QR Menü"],
  authors: [{ name: "QR Publish", url: publicAppUrl }],
  creator: "QR Publish",
  icons: {
    icon: [
      { url: `/favicon.ico?v=${BRAND_ASSET_VERSION}`, type: "image/x-icon", sizes: "any" },
      { url: `${iconImage.src}?v=${BRAND_ASSET_VERSION}`, type: "image/webp", sizes: `${iconImage.width}x${iconImage.height}` },
    ],
    shortcut: [{ url: `/favicon.ico?v=${BRAND_ASSET_VERSION}`, type: "image/x-icon", sizes: "any" }],
    apple: [{ url: `/icons/apple-touch-icon.png?v=${BRAND_ASSET_VERSION}`, type: "image/png", sizes: "180x180" }],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  appleWebApp: {
    capable: true,
    title: "QR Publish",
    statusBarStyle: "black-translucent",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const themeScript = `try{var k=${JSON.stringify(THEME_STORAGE_KEY)},t=localStorage.getItem(k),l=${JSON.stringify(LEGACY_THEME_STORAGE_KEYS)};if(!t){for(var i=0;i<l.length;i++){t=localStorage.getItem(l[i]);if(t){localStorage.setItem(k,t);break;}}}t=t||'light';document.documentElement.classList.toggle('dark',t==='dark');document.documentElement.setAttribute('data-theme',t);}catch(e){}`;
  return (
    <html lang="tr" suppressHydrationWarning className="scroll-smooth">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen bg-slate-50 dark:bg-[#030712] font-sans antialiased text-slate-900 dark:text-slate-100 selection:bg-violet-500/30 selection:text-violet-900 dark:selection:text-violet-200 overflow-x-hidden">
        <ClientProviders gtmId={gtmId}>
          {children}
        </ClientProviders>
      </body>
    </html>
  );
}
