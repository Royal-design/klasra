import Image from "next/image";
import { BookOpen, GraduationCap, Laptop, Microscope, Users } from "lucide-react";

const GALLERY_CARDS = [
  {
    title: "Primary & Junior Classrooms",
    subtitle: "Warm, structured learning built for Primary 1–6 through Senior Secondary.",
    badge: "Primary & Secondary",
    icon: GraduationCap,
    src: "/images/primary-classroom.jpg",
    alt: "Primary school pupils raising hands and learning with their teacher",
    span: "md:col-span-7",
  },
  {
    title: "Digital CBT & Exam Labs",
    subtitle: "Timed quizzes, CA tests, and exams with auto-grading and paper attachments.",
    badge: "CBT Ready",
    icon: Laptop,
    src: "/images/cbt-computer-lab.jpg",
    alt: "Students taking a computer-based test in a modern school computer lab",
    span: "md:col-span-5",
  },
  {
    title: "Practical Science & Subject Labs",
    subtitle: "Structured modules, lesson videos, and rich assignments for every subject.",
    badge: "STEM & Humanities",
    icon: Microscope,
    src: "/images/science-lab.jpg",
    alt: "Secondary students conducting a science experiment with their teacher",
    span: "md:col-span-5",
  },
  {
    title: "Modern Campus Libraries & Study",
    subtitle: "Every school gets its own branded public landing page and private workspace.",
    badge: "Custom School Pages",
    icon: BookOpen,
    src: "/images/campus-library.jpg",
    alt: "Students collaborating in a sunlit modern school library",
    span: "md:col-span-7",
  },
];

export function CampusGallery() {
  return (
    <section className="py-20 bg-background">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Built for Real Schools
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              From Primary classrooms to Senior Secondary CBT halls.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              Whether you run a primary academy, a secondary college, or a
              combined K–12 campus, Klasra adapts to your levels, terminology,
              and school brand.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
            <Users className="h-3.5 w-3.5 text-primary" />
            <span>Custom /s/your-school landing page included</span>
          </div>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-12">
          {GALLERY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className={`group relative overflow-hidden rounded-3xl border border-border bg-card shadow-sm ${card.span}`}
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <Image
                    src={card.src}
                    alt={card.alt}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                    <Icon className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{card.badge}</span>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                    <h3 className="font-display text-lg font-bold tracking-tight">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-200">
                      {card.subtitle}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
