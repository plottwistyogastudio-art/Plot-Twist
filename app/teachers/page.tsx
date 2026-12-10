import type { Metadata } from "next";
import CtaBand from "@/components/CtaBand";
import TeacherCard from "@/components/TeacherCard";
import { teacherCards } from "@/data/teachers";
import { getConfig } from "@/lib/config";

export const metadata: Metadata = { title: "Teachers", description: "Meet the teachers at Plot Twist Studio." };

export const dynamic = "force-dynamic";

export default async function TeachersPage() {
  const teachers = teacherCards((await getConfig()).teachers);
  return (
    <>
      <section className="container page">
        <div className="eyebrow">Teachers</div>
        <h1 className="h1 h1-page">
          Meet the <em>people</em> behind the plot
        </h1>
        <p className="lead">
          Our teachers bring warmth, clear guidance and a little fun to every class. Find the style and voice that suits you.
        </p>
        <div className="grid grid-3 teachers-grid">
          {teachers.map((t) => (
            <TeacherCard key={t.id} teacher={t} full />
          ))}
        </div>

        <div className="join-coach">
          <div className="eyebrow">Teach with us</div>
          <h2 className="h2">Interested in becoming a coach?</h2>
          <p>We&apos;re always happy to meet warm, curious teachers. Send your resume and a few lines about your practice to{" "}
            <a className="text-link" href="mailto:career@plottwist.id?subject=Coach%20application">career@plottwist.id</a>.</p>
        </div>
      </section>

      <CtaBand
        title="Not sure who to practise with?"
        text="Start with the class guide, or book a private session and we will match you with the right teacher."
        button="Read the class guide"
        href="/class-guide"
      />
    </>
  );
}
