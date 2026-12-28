import QrEditor from "@/components/dashboard/QrEditor";

export default async function NewQrPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; url?: string; draft?: string }>;
}) {
  const query = await searchParams;
  return (
    <main className="publish">
      <div className="pub-wrap">
        <QrEditor
          mode={query.type === "menu" ? "menu" : "url"}
          initialUrl={query.url}
          resume={query.draft === "1" && query.type === "menu"}
        />
      </div>
    </main>
  );
}
