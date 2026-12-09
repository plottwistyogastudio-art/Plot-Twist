import type { Metadata } from "next";
import InviteEvents from "@/components/InviteEvents";

export const metadata: Metadata = { title: "Events", description: "Special gatherings at Plot Twist Studio." };
export const dynamic = "force-dynamic";

export default function EventsPage() {
  return (
    <section className="container page">
      <div className="eyebrow">Events</div>
      <h1 className="h1 h1-page">Gatherings at <em>Plot Twist</em></h1>
      <p className="lead">Some of our events are by invitation only. If you&apos;re on the list, log in to open yours.</p>
      <InviteEvents />
    </section>
  );
}
