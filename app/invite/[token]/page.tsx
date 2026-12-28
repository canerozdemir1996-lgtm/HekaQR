import type { Metadata } from "next";
import InviteAcceptanceClient from "./InviteAcceptanceClient";

export const metadata: Metadata = {
  title: "Organizasyon Daveti | QR Publish",
  description: "QR Publish organizasyon davetinizi görüntüleyin ve kabul edin.",
  robots: { index: false, follow: false },
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  return <InviteAcceptanceClient token={(await params).token} />;
}
