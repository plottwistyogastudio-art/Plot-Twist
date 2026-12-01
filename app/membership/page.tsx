import type { Metadata } from "next";
import Link from "next/link";
import CtaBand from "@/components/CtaBand";
import { BIRTHDAY_GIFT, FIRST_SEASON, POINTS_EXPIRE_DAYS, POINTS_PER_CREDIT, TIERS } from "@/data/points";

export const metadata: Metadata = {
  title: "Membership",
  description: "Earn points on every class you buy. Warrior, Goddess and Lotus: what each tier gets at Plot Twist Studio.",
};

const [warrior, goddess, lotus] = TIERS;
const fmt = (n: number) => n.toLocaleString("en-US");
const Yes = () => <span className="cmp-yes">Yes</span>;
const No = () => <span className="cmp-no">No</span>;

export default function MembershipPage() {
  return (
    <>
      <section className="container page">
        <div className="eyebrow">Membership</div>
        <h1 className="h1 h1-page">
          Warrior, Goddess, <em>Lotus</em>
        </h1>
        <p className="lead">
          Every class you buy earns points. Earn enough in a season and you move up. Once you reach a tier, you keep it for the rest of that season and the whole next one.
        </p>

        <div className="cmp">
          <table>
            <thead>
              <tr>
                <th />
                <th><small>Start here</small>{warrior.name}</th>
                <th><small>{fmt(goddess.min)} points</small>{goddess.name}</th>
                <th className="cmp-hl"><small>{fmt(lotus.min)} points</small>{lotus.name}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="cmp-sec"><td colSpan={4}>Earning</td></tr>
              <tr><th scope="row">How you get it</th><td>Every member</td><td>Earn {fmt(goddess.min)} points in a season</td><td className="cmp-hl">Earn {fmt(lotus.min)} points in a season</td></tr>
              <tr><th scope="row">Points per class credit</th><td>{POINTS_PER_CREDIT}</td><td>{POINTS_PER_CREDIT * goddess.multiplier}</td><td className="cmp-hl"><b>{POINTS_PER_CREDIT * lotus.multiplier}</b> (×{lotus.multiplier})</td></tr>
              <tr><th scope="row">Points expire</th><td colSpan={3}>After {POINTS_EXPIRE_DAYS / 365 === 1 ? "12 months" : `${POINTS_EXPIRE_DAYS} days`} without buying a package. Every package you buy gives you another year.</td></tr>
              <tr><th scope="row">How long you keep your tier</th><td>Always (starting tier)</td><td>Rest of the season and the next one</td><td className="cmp-hl">Rest of the season and the next one</td></tr>
              <tr className="cmp-sec"><td colSpan={4}>Rewards</td></tr>
              <tr><th scope="row">Trade points for rewards</th><td><Yes /></td><td><Yes /></td><td className="cmp-hl"><Yes /></td></tr>
              <tr><th scope="row">Goddess rewards (like the tote)</th><td><No /></td><td><Yes /></td><td className="cmp-hl"><Yes /></td></tr>
              <tr><th scope="row">Lotus Reward (a 10 class pack)</th><td><No /></td><td><No /></td><td className="cmp-hl"><Yes /></td></tr>
              <tr><th scope="row">Birthday gift</th><td>{BIRTHDAY_GIFT.silver.text}</td><td>{BIRTHDAY_GIFT.gold.text}</td><td className="cmp-hl">{BIRTHDAY_GIFT.platinum.text}</td></tr>
              <tr className="cmp-sec"><td colSpan={4}>Events</td></tr>
              <tr><th scope="row">On the mat events</th><td><No /></td><td>Yes</td><td className="cmp-hl">Yes, plus Lotus-only</td></tr>
              <tr><th scope="row">Off the mat events</th><td><No /></td><td>Yes</td><td className="cmp-hl">Yes, plus Lotus-only</td></tr>
            </tbody>
          </table>
        </div>

        <div className="card card-sand cmp-notes">
          <h2 className="card-title">Good to know</h2>
          <ul>
            <li><b>On the mat</b> events happen in the studio: workshops, special classes and practices with guests. <b>Off the mat</b> events are everything around it: brunch, talks, walks and community time.</li>
            <li>Your tier follows the points you earn before the multiplier. Trading points for rewards never lowers your tier, and neither does points expiring.</li>
            <li>The first season runs from our opening until 31 December {FIRST_SEASON}. After that, a season is one calendar year.</li>
            <li>Free classes and credits you get from rewards do not earn points.</li>
            <li>Your birthday gift is ready in your birthday month. Add your birthdate in My account to get it.</li>
          </ul>
        </div>

        <div className="btn-row">
          <Link href="/account#points" className="btn btn-primary">See my points</Link>
          <Link href="/packages" className="btn btn-outline">View packages</Link>
        </div>
      </section>
      <CtaBand />
    </>
  );
}
