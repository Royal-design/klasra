import Image from "next/image";
import { BookOpen, GraduationCap, Laptop, Microscope } from "lucide-react";

const GALLERY_CARDS = [
  {
    title: "Primary & Junior Classrooms",
    subtitle:
      "Warm, structured learning built for Primary 1–6 through Senior Secondary.",
    badge: "Primary & Secondary",
    icon: GraduationCap,
    src: "/images/primary-classroom.jpg",
    alt: "Primary school pupils raising hands and learning with their teacher",
    span: "md:col-span-7",
  },
  {
    title: "Digital CBT & Exam Labs",
    subtitle:
      "Timed quizzes, CA tests, and exams with auto-grading, proctoring, and exam papers.",
    badge: "CBT Ready",
    icon: Laptop,
    src: "/images/cbt-computer-lab.jpg",
    alt: "Students taking a computer-based test in a modern school computer lab",
    span: "md:col-span-5",
  },
  {
    title: "Practical Science & Subject Labs",
    subtitle:
      "Structured modules, lesson videos, and rich assignments for every subject.",
    badge: "STEM & Humanities",
    icon: Microscope,
    src: "/images/science-lab.jpg",
    alt: "Secondary students conducting a science experiment with their teacher",
    span: "md:col-span-5",
  },
  {
    title: "Modern Campus Libraries & Study",
    subtitle:
      "Past exam papers, e-books, timetables, and term report cards in one calm workspace.",
    badge: "Digital Library",
    icon: BookOpen,
    src: "/images/campus-library.jpg",
    alt: "Students collaborating in a sunlit modern school library",
    span: "md:col-span-7",
  },
];

export function CampusGallery() {
  return (
    <section className="bg-background py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
            Built for Real Schools
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            From Primary classrooms to Senior Secondary CBT halls.
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Whether you run a primary academy, a secondary college, or a
            combined K–12 campus, Klasra adapts to your levels, terminology,
            and school identity.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-12">
          {GALLERY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className={`group relative h-[280px] overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition-all duration-300 hover:border-primary/40 hover:shadow-xl sm:h-[320px] lg:h-[360px] ${card.span}`}
              >
                <Image
                  src={card.src}
                  alt={card.alt}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/10" />
                <div className="absolute left-5 top-5 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                  <Icon className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{card.badge}</span>
                </div>
                <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                  <h3 className="font-display text-xl font-bold tracking-tight">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-zinc-200 sm:text-sm">
                    {card.subtitle}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
