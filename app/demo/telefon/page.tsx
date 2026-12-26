import "./trial.css";
import "../../publish.css";
import "@/components/restaurant/restaurant.css";
import PhoneTrial from "./PhoneTrial";

export const metadata = {
  title: "Masa siparişi denemesi | QR Publish",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Page() {
  return <PhoneTrial />;
}
