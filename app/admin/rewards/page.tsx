import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";
import RewardsAdminView from "@/components/admin/RewardsAdminView";

export const metadata: Metadata = { title: "Rewards", robots: { index: false } };

export default function RewardsPage() {
  return <AdminShell><RewardsAdminView /></AdminShell>;
}
