import type { Metadata } from "next";
import GiftReceive from "@/components/GiftReceive";

export const metadata: Metadata = { title: "Your gift", robots: { index: false, follow: false } };

export default async function GiftCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <section className="container page flow-page">
      <GiftReceive code={code} />
    </section>
  );
}
