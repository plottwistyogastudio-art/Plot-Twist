import type { Metadata } from "next";
import PhotoshootBook from "@/components/PhotoshootBook";

export const metadata: Metadata = {
  title: "Light & Dark Twist photoshoot",
  description: "Yoga photoshoot at Plot Twist Studio, Saturday 30 January 2027. Pick your slot and backdrop.",
};
export const dynamic = "force-dynamic";

export default function PhotoshootPage() {
  return (
    <section className="container page" style={{ maxWidth: 1000 }}>
      <PhotoshootBook />
    </section>
  );
}
