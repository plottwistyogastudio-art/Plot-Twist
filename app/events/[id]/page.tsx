import type { Metadata } from "next";
import InviteView from "@/components/InviteView";

export const metadata: Metadata = { title: "Your invitation", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: Promise<{ id: string }> }) {
  return <section className="container page"><InviteView id={(await params).id} /></section>;
}
