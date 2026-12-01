import type { Metadata } from "next";
import GiftBuy from "@/components/GiftBuy";

export const metadata: Metadata = {
  title: "Gift cards",
  description: "Give someone yoga at Plot Twist Studio. Pick a class pack, add a message, and send it by email or WhatsApp.",
};

export default function GiftPage() {
  return (
    <section className="container page" style={{ maxWidth: 1100 }}>
      <GiftBuy />
    </section>
  );
}
