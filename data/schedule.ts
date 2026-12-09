import { toISO } from "@/lib/dates";
import { defaultTeachers, type TeacherRec } from "@/data/teachers";
import { applyLaunchTimetable } from "@/data/timetable";
import { DEFAULT_DESCRIPTIONS, descKey } from "@/data/classInfo";

export const CLASS_TYPES = ["Vinyasa", "Slow Flow", "Hatha", "Hatha Vinyasa", "Power Yoga", "Yin", "Restorative", "Prenatal", "Mat Pilates"] as const;
export type ClassTypeName = (typeof CLASS_TYPES)[number];

// One class as shown on the website (teacher name already filled in)
export type ClassSession = {
  time: string;
  name: string;
  type: ClassTypeName;
  duration: string;
  level: string;
  teacher: string;
  sub?: boolean;       // taught by a sub (another coach) on this date: the site adds "(sub)" after the name
  cancelled?: boolean; // cancelled for this date only (e.g. too few people)
  free?: boolean;      // 0 credit: any signed-in member can book, no credit needed
  desc?: string;       // short description, shown when the class title is tapped
  special?: boolean;   // a one-off class (workshop, special date): shown with a SPECIAL tag
  invite?: string;     // invitation-only event id: only guests who said yes are booked (see lib/invite.ts)
};

// One class as stored (points at a teacher by id, so renaming a teacher updates every class)
export type SlotRec = {
  time: string;
  name: string;
  type: ClassTypeName;
  duration: string;
  level: string;
  teacherId: string;
  free?: boolean;
  invite?: string;
};

// Everything the admin can edit. Saved in the database (table site_config).
export type SiteConfig = {
  teachers: TeacherRec[];
  week: SlotRec[][];                       // 7 days, index 0 = Sunday ... 6 = Saturday
  closedDates: string[];                   // "YYYY-MM-DD": no classes that day
  extraClasses: Record<string, SlotRec[]>; // one-off classes on a date
  substitutes: Record<string, string>;     // "YYYY-MM-DD_HH:MM" -> teacher id (cover for one class)
  cancelledClasses: string[];              // "YYYY-MM-DD_HH:MM": this one class is cancelled (stays visible, cannot be booked)
  descriptions: Record<string, string>;    // class name (lower case) -> short description
};

// Used until a schedule is saved in the admin page (or if the database is unreachable).
export const defaultConfig: SiteConfig = applyLaunchTimetable({
  teachers: defaultTeachers,
  week: [[], [], [], [], [], [], []],
  closedDates: [],
  extraClasses: {},
  substitutes: {},
  cancelledClasses: [],
  descriptions: DEFAULT_DESCRIPTIONS,
});

// ---- Opening + how far ahead visitors can browse ----
export const OPENING_DATE = "2026-10-15"; // no classes before this day
export const CLASS_CAPACITY = 12; // mats per class
export const STUDIO_MAT_LIMIT = 5; // studio mats the studio can lend per class
export const WEEKS_AHEAD = 4; // visitors can browse this week plus 4 more weeks

export const TEACHER_TBA = "Teacher TBA";

export function getClasses(date: Date, cfg: SiteConfig = defaultConfig): ClassSession[] {
  const iso = toISO(date);
  if (cfg.closedDates.includes(iso)) return [];
  const extras = cfg.extraClasses[iso] ?? [];
  const slots = [...(cfg.week[date.getUTCDay()] ?? []), ...extras];
  return slots
    .map((slot) => {
      const { teacherId, ...c } = slot;
      const special = extras.includes(slot);
      const desc = (cfg.descriptions ?? {})[descKey(c.name)];
      const id = cfg.substitutes[`${iso}_${c.time}`] || teacherId;
      const cancelled = (cfg.cancelledClasses ?? []).includes(`${iso}_${c.time}`);
      const sub = !!cfg.substitutes[`${iso}_${c.time}`] && id !== teacherId;
      return { ...c, teacher: cfg.teachers.find((t) => t.id === id)?.name ?? TEACHER_TBA, ...(sub ? { sub: true } : {}), ...(cancelled ? { cancelled: true } : {}), ...(desc ? { desc } : {}), ...(special ? { special: true } : {}) };
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

export const typeFilters = ["All", ...CLASS_TYPES] as const;
