"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Building2,
  GraduationCap,
  HeartHandshake,
  Loader2,
  LogIn,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { KlasraLogo } from "@/components/brand/klasra-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiRequest } from "@/lib/api-client";

interface PublicSchoolProfile {
  name: string;
  slug: string;
  school_type: "primary" | "secondary" | "combined" | string;
  motto: string;
  about_text: string;
  admissions_note: string;
  brand_color: string;
  logo_url: string;
  hero_image_url: string;
  gallery_images: string[];
  contact_email: string;
  contact_phone: string;
  address: string;
  year_level_label: string;
  term_label: string;
  class_group_label: string;
  year_levels: string[];
  subject_count: number;
}

const SCHOOL_TYPE_LABELS: Record<string, string> = {
  primary: "Primary School",
  secondary: "Secondary School",
  combined: "Primary & Secondary School",
};

const DEFAULT_HERO_BY_TYPE: Record<string, string> = {
  primary: "/images/primary-classroom.jpg",
  secondary: "/images/hero-classroom.jpg",
  combined: "/images/campus-library.jpg",
};

const DEFAULT_GALLERY = [
  "/images/primary-classroom.jpg",
  "/images/science-lab.jpg",
  "/images/cbt-computer-lab.jpg",
  "/images/campus-library.jpg",
];

export default function PublicSchoolLandingPage() {
  const params = useParams<{ slug: string }>();
  const slug = (params?.slug || "").trim().toLowerCase();

  const { data: school, isLoading, isError } = useQuery<PublicSchoolProfile>({
    queryKey: ["public-school", slug],
    queryFn: () => apiRequest(`/schools/public/${encodeURIComponent(slug)}`),
    enabled: Boolean(slug),
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading school portal...
        </div>
      </div>
    );
  }

  if (isError || !school) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
        <Building2 className="h-12 w-12 text-muted-foreground" />
        <h1 className="mt-4 font-display text-2xl font-bold text-foreground">
          School page not found
        </h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          We couldn&apos;t find an active school matching{" "}
          <span className="font-mono font-semibold text-foreground">/{slug}</span>.
          Double-check the school link or sign in via Klasra.
        </p>
        <div className="mt-6 flex gap-3">
          <Button asChild>
            <Link href="/login">Portal Sign In</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">Back to Klasra</Link>
          </Button>
        </div>
      </div>
    );
  }

  const brand = school.brand_color || "#059669";
  const heroSrc =
    school.hero_image_url ||
    DEFAULT_HERO_BY_TYPE[school.school_type] ||
    "/images/hero-classroom.jpg";
  const gallery =
    school.gallery_images.length > 0 ? school.gallery_images : DEFAULT_GALLERY;
  const typeLabel = SCHOOL_TYPE_LABELS[school.school_type] || "School Portal";
  const initials = school.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Top School Navbar */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {school.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={school.logo_url}
                alt={`${school.name} logo`}
                className="h-9 w-9 rounded-xl border border-border object-cover"
              />
            ) : (
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold text-white shadow-sm"
                style={{ backgroundColor: brand }}
              >
                {initials || "S"}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-foreground sm:text-base">
                {school.name}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {typeLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild size="sm" variant="outline" className="hidden sm:inline-flex">
              <Link href="/register/student">
                <UserPlus className="h-3.5 w-3.5" />
                Register
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              style={{ backgroundColor: brand, color: "#ffffff" }}
            >
              <Link href="/login">
                <LogIn className="h-3.5 w-3.5" />
                Portal Login
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Full-Bleed Photo Hero */}
        <section className="relative overflow-hidden bg-[#0B1120]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={heroSrc}
            alt={`${school.name} campus`}
            className="absolute inset-0 h-full w-full object-cover opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120] via-[#0B1120]/65 to-[#0B1120]/30" />

          <div className="relative mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
            <div className="max-w-2xl">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white shadow-sm"
                style={{ backgroundColor: brand }}
              >
                <GraduationCap className="h-3.5 w-3.5" />
                {typeLabel}
              </span>
              <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
                {school.name}
              </h1>
              {school.motto && (
                <p className="mt-3 text-base font-medium italic text-emerald-200 sm:text-lg">
                  &ldquo;{school.motto}&rdquo;
                </p>
              )}
              <p className="mt-4 text-sm leading-relaxed text-zinc-200 sm:text-base">
                {school.about_text ||
                  `Welcome to the official digital learning portal for ${school.name}. Access lessons, assignments, timed CBT assessments, attendance, and parent progress updates in one secure workspace.`}
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                <Button
                  asChild
                  size="lg"
                  style={{ backgroundColor: brand, color: "#ffffff" }}
                >
                  <Link href="/login">
                    Sign In to School Portal
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  <Link href="/register/student">
                    <UserPlus className="h-4 w-4" />
                    Student Registration
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* Academic Snapshot & Portals */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid gap-5 md:grid-cols-3">
            <Card>
              <CardContent className="space-y-2 pt-6">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: brand }}
                >
                  <BookOpen className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-bold text-foreground">
                  Structured Academics
                </h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {school.subject_count > 0
                    ? `${school.subject_count} active subjects configured across ${
                        school.year_levels.length || "our"
                      } ${school.year_level_label.toLowerCase()}s.`
                    : "Organized lessons, worksheets, videos, and timed quizzes per class."}
                </p>
                {school.year_levels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {school.year_levels.slice(0, 8).map((lvl) => (
                      <Badge key={lvl} variant="secondary" className="text-[11px]">
                        {lvl}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-2 pt-6">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: brand }}
                >
                  <HeartHandshake className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-bold text-foreground">
                  Verified Parent Portal
                </h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Parents and guardians receive verified access to published
                  assignment grades, exam scores, teacher feedback, and daily
                  attendance.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-2 pt-6">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: brand }}
                >
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-bold text-foreground">
                  Admissions &amp; Onboarding
                </h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {school.admissions_note ||
                    "New students can register using an official school code or class invitation link issued by the school administration."}
                </p>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Campus Photo Gallery */}
        <section className="border-y border-border bg-muted/25 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Life &amp; Learning at {school.name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Modern classrooms, digital assessments, and collaborative study spaces.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {gallery.slice(0, 4).map((src, idx) => (
                <div
                  key={`${src}-${idx}`}
                  className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`${school.name} campus view ${idx + 1}`}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Contact & Footer */}
      <footer className="border-t border-border bg-card py-10">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="space-y-1.5 text-xs text-muted-foreground">
            <p className="font-display text-sm font-bold text-foreground">
              {school.name}
            </p>
            {school.address && (
              <p className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                {school.address}
              </p>
            )}
            <div className="flex flex-wrap gap-4">
              {school.contact_email && (
                <span className="flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-primary" />
                  {school.contact_email}
                </span>
              )}
              {school.contact_phone && (
                <span className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-primary" />
                  {school.contact_phone}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Powered by</span>
            <Link href="/" aria-label="Klasra">
              <KlasraLogo />
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
