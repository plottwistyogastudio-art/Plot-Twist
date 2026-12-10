import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";
import PromotionsView from "@/components/admin/PromotionsView";

export const metadata: Metadata = { title: "Promotions", robots: { index: false } };

export default function PromotionsPage() {
  return <AdminShell><PromotionsView /></AdminShell>;
}
