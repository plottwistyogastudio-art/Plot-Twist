import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";
import InvitesAdminView from "@/components/admin/InvitesAdminView";

export const metadata: Metadata = { title: "Invitations", robots: { index: false } };

export default function InvitesPage() {
  return <AdminShell><InvitesAdminView /></AdminShell>;
}
