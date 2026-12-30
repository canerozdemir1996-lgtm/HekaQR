import { redirect } from "next/navigation";
import CardStudio from "@/components/dashboard/CardStudio";

export default async function CardBuilder({searchParams}: {searchParams: Promise<{id?: string; draft?: string}>}) {
  const {id, draft} = await searchParams;
  if (id) redirect("/dashboard/qrcodes/" + encodeURIComponent(id) + "/edit");
  return <main className="publish"><div className="pub-wrap">
    <CardStudio resume={draft === "1"}/>
  </div></main>;
}
