import { redirect } from "next/navigation";

// Coach fees now live on the Coaches page
export default function CoachFeesPage() {
  redirect("/admin/coaches");
}
