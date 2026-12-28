import Pilot from "@/components/restaurant/Pilot";
export const metadata = { title: "Tatlıcı denemesi", robots: { index: false, follow: false } };
export default async function Demo({ searchParams }: { searchParams: Promise<{ masa?: string }> }) {
  const { masa } = await searchParams;
  return <Pilot demo table={Number(masa) || 0} />;
}
