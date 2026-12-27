import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";
import PhotoshootAdminView from "@/components/admin/PhotoshootAdminView";

export const metadata: Metadata = { title: "Photoshoot", robots: { index: false } };

export default function PhotoshootAdminPage() {
  return <AdminShell><PhotoshootAdminView /></AdminShell>;
}
