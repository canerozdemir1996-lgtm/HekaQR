import TransferPanel from "@/components/restaurant/TransferPanel";
import "@/components/restaurant/restaurant.css";
export default function Transfers() {
  return (
    <div className="cafe-admin">
      <h1>Havale onayları</h1>
      <TransferPanel owner />
    </div>
  );
}
