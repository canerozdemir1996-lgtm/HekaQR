import { redirect } from "next/navigation";
import QrEditor from "@/components/dashboard/QrEditor";

export default async function NewQrPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; mode?: string; url?: string; draft?: string }>;
}) {
  const query = await searchParams;
  if (query.mode === "bulk") redirect("/dashboard/bulk");
  if (query.type === "vcard") redirect("/dashboard/vcard-builder");
  return (
    <main className="publish">
      <div className="pub-wrap">
        <QrEditor
          mode={query.type === "menu" ? "menu" : "url"}
          initialUrl={query.url}
          linkDraft={query.draft === "link"}
          resume={query.draft === "1" && query.type === "menu"}
        />
      </div>
    </main>
  );
}
