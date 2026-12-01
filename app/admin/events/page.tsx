import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";
import EventsAdminView from "@/components/admin/EventsAdminView";

export const metadata: Metadata = { title: "Events", robots: { index: false } };

export default function EventsPage() {
  return <AdminShell><EventsAdminView /></AdminShell>;
}
