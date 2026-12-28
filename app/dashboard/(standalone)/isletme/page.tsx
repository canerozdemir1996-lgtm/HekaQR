import Pilot from "@/components/restaurant/Pilot";
export default async function Business({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; tab?: string }>;
}) {
  const { id, tab } = await searchParams;
  return <Pilot id={id} initialTab={tab} />;
}
