import Link from "next/link";
import type { Metadata } from "next";
import PackageCard from "@/components/PackageCard";
import TrialDeals from "@/components/TrialDeals";
import { firstPlot, firstPlotOpen, firstPlotWindow, grandOpening, grandOpeningOpen, grandOpeningWindow, packages, promo1111, promo1111Open, promo1111Window, twistmas, twistmasOpen } from "@/data/packages";
import { site } from "@/data/site";

export const metadata: Metadata = { title: "Packages", description: "Drop-in, 5-class and 10-class yoga packages at Plot Twist Studio, Lippo Karawaci." };

const faqs = [
  { q: "What is First Plot?", a: "Our opening deal for new members: a 3-class or 5-class package at a special price. You can buy one First Plot package per person, and only during the opening window." },
  { q: "How do I book a class?", a: "Choose a class on the schedule and tap Book. You will need an active package or a drop-in purchase to reserve your spot." },
  { q: "Can I cancel or reschedule?", a: "Yes. Cancel up to 12 hours before class to keep your credit. Late cancellations and no-shows may use a class." },
  { q: "Do packages expire?", a: "Drop-in is valid for 7 days from purchase. The 5-class pack is valid for 5 weeks and the 10-class pack for 10 weeks, counted from your first booking. First Plot is valid for 3 or 5 weeks, also counted from your first booking." },
  { q: "Can I share a package?", a: "Packages are personal and cannot be shared, but you are welcome to bring a friend with a drop-in." },
];

// Rebuilt at most once an hour, so First Plot disappears by itself after its end date
export const revalidate = 300;

export default function PackagesPage() {
  return (
    <>
      <section className="container page">
        <div className="eyebrow">Packages</div>
        <h1 className="h1 h1-page">
          Find your <em>rhythm</em>
        </h1>
        <p className="lead">
          {firstPlotOpen() ? "Start with our opening deal, or choose a regular package. " : "Choose the package that fits your rhythm. "}
          Every package works for any class on the schedule.
        </p>

        {twistmasOpen() && (
        <div className="deal">
          <div className="eyebrow">Christmas special</div>
          <h2 className="h2 deal-title">Twistmas</h2>
          <p className="muted deal-text">
            Special Christmas prices on 5, 10 and 20 classes, open to everyone. Promo codes and referral discounts do not apply to these packs.
          </p>
          <div className="grid grid-3 deal-grid">
            {twistmas.map((p) => (
              <PackageCard key={p.id} pkg={p} />
            ))}
          </div>
        </div>
        )}

        {grandOpeningOpen() && (
        <div className="deal">
          <div className="eyebrow">Grand Opening · {grandOpeningWindow}</div>
          <h2 className="h2 deal-title">Grand Opening Week</h2>
          <p className="muted deal-text">
            Welcome to Plot Twist. Special prices on 3, 5 and 10 classes, open to everyone. Promo codes and referral discounts do not apply to these packs.
          </p>
          <div className="grid grid-3 deal-grid">
            {grandOpening.map((p) => (
              <PackageCard key={p.id} pkg={p} />
            ))}
          </div>
        </div>
        )}

        {promo1111Open() && (
        <div className="deal">
          <div className="eyebrow">Single-date sale · {promo1111Window}</div>
          <h2 className="h2 deal-title">Twist of Eleven</h2>
          <p className="muted deal-text">
            Three days only. Buy 11 classes and get 1 free. Promo codes and referral discounts do not apply to these packs.
          </p>
          <div className="grid grid-3 deal-grid">
            {promo1111.map((p) => (
              <PackageCard key={p.id} pkg={p} />
            ))}
          </div>
        </div>
        )}

        <TrialDeals />

        {firstPlotOpen() && (
        <div className="deal">
          <div className="eyebrow">Opening deal · {firstPlotWindow}</div>
          <h2 className="h2 deal-title">First Plot</h2>
          <p className="muted deal-text">
            Your first chapter at Plot Twist. New members only, one First Plot package per person.
          </p>
          <div className="grid grid-2 deal-grid">
            {firstPlot.map((p) => (
              <PackageCard key={p.id} pkg={p} />
            ))}
          </div>
        </div>
        )}

        <h2 className="h3 regular-title">Regular packages</h2>
        <div className="grid grid-3">
          {packages.map((p) => (
            <PackageCard key={p.id} pkg={p} />
          ))}
        </div>

        <div className="note-band note-outline">
          <div>
            <h2 className="h3">Gift cards</h2>
            <p className="muted">
              Give a class pack to a friend. Pick a card, add a message, and we send it by email or as a WhatsApp link.
            </p>
          </div>
          <Link href="/gift" className="btn btn-outline">Send a gift card</Link>
        </div>

        <div className="note-band note-outline">
          <div>
            <h2 className="h3">Private sessions</h2>
            <p className="muted">
              One-on-one practice with a teacher of your choice, tailored to your goals. Great for beginners and for going deeper.
            </p>
          </div>
          <a href={site.whatsappUrl} className="btn btn-outline">Enquire on WhatsApp</a>
        </div>
      </section>

      <section className="container section-tight faq-layout">
        <div>
          <h2 className="h2">Good to know</h2>
          <p className="muted faq-intro">Questions about booking, cancelling or using your package.</p>
        </div>
        <div className="faq">
          {faqs.filter((f) => firstPlotOpen() || f.q !== "What is First Plot?").map((f, i) => (
            <details key={f.q} open={i === 0}>
              <summary>
                <span>{f.q}</span>
                <span className="faq-icon" aria-hidden="true" />
              </summary>
              <p className="muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
