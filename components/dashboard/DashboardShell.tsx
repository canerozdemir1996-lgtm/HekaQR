"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Settings } from "lucide-react";
import { Wordmark } from "@/components/landing/Frame";
import { useSession } from "@/hooks/useSupabaseSession";
import { signOutAndRedirect } from "@/lib/auth-client";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { data } = useSession();
  const path = usePathname();
  const admin = data?.user?.role === "admin" || data?.user?.role === "owner";
  return (
    <div className="publish">
      <header className="pub-header">
        <div className="pub-wrap">
          <Wordmark />
          <nav aria-label="Panel">
            {[
              ["/dashboard?codes=1", "Kodlarım"],
              ["/dashboard/folders", "Klasörler"],
              ["/dashboard/isletme", "İşletme"],
              ["/pricing", "Planlar"],
            ].map(([href, text]) => (
              <Link key={href} href={href} aria-current={path === href.split("?")[0] ? "page" : undefined}>
                {text}
              </Link>
            ))}
          </nav>
          <div className="pub-actions">
            {admin && <Link href="/admin">Yönetim</Link>}
            <Link href="/dashboard/profile" aria-label="Hesabım">
              <Settings size={20} />
            </Link>
            <button aria-label="Çıkış yap" onClick={() => signOutAndRedirect({ callbackUrl: "/login" })}>
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>
      <main className="pub-wrap pb-24">{children}</main>
    </div>
  );
}
