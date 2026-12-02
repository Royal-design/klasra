"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  GraduationCap,
  HeartHandshake,
  Shield,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/lib/auth-context";

interface QuickAction {
  title: string;
  description: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

export default function DashboardPage() {
  const { user, activeMembership } = useAuth();

  const pendingMemberships = (user?.memberships || []).filter(
    (m) => m.status === "pending"
  );

  const quickActions: QuickAction[] = [];
  if (user?.is_platform_admin) {
    quickActions.push(
      {
        title: "Schools Directory",
        description: "Onboard new schools, inspect status, or suspend/reactivate.",
        href: "/platform/schools",
        icon: Shield,
      },
      {
        title: "Platform Admins",
        description: "Invite co-administrators by email or revoke platform access.",
        href: "/platform/admins",
        icon: Users,
      }
    );
  }
  const role = activeMembership?.role;
  if (role === "school_admin") {
    quickActions.push(
      {
        title: "Academic Setup",
        description: "Manage sessions, terms, levels, arms, subjects & enrollments.",
        href: "/school/academics",
        icon: Building2,
      },
      {
        title: "Users & Invites",
        description: "Invite staff, approve students, or bulk import CSV/XLSX.",
        href: "/school/users",
        icon: Users,
      },
      {
        title: "Guardian Links",
        description: "Approve or revoke parent-to-child links.",
        href: "/school/guardians",
        icon: HeartHandshake,
      },
      {
        title: "School Profile",
        description: "Configure school terminology and settings.",
        href: "/school/settings",
        icon: SlidersHorizontal,
      }
    );
  } else if (role === "teacher") {
    quickActions.push(
      {
        title: "My Offerings & Lessons",
        description: "Publish notes, embed videos, and upload 50 MB lesson media.",
        href: "/teacher/offerings",
        icon: BookOpen,
      },
      {
        title: "Assignments & Grading",
        description: "Create assignments and review submissions in split-screen.",
        href: "/teacher/assignments",
        icon: ClipboardList,
      },
      {
        title: "Quizzes & Exams",
        description: "Build auto-graded quizzes, CA tests, and exams.",
        href: "/teacher/assessments",
        icon: FileCheck2,
      },
      {
        title: "Attendance Roll Call",
        description: "One-tap daily Present/Absent/Late/Excused tracking.",
        href: "/teacher/attendance",
        icon: CalendarCheck2,
      }
    );
  } else if (role === "student") {
    quickActions.push(
      {
        title: "My Classes",
        description: "Read lessons, watch videos, and submit assignments.",
        href: "/student/classes",
        icon: BookOpen,
      },
      {
        title: "Quizzes & Exams",
        description: "Take timed quizzes, CA tests, and exams in focus mode.",
        href: "/student/assessments",
        icon: FileCheck2,
      },
      {
        title: "My Grades & Results",
        description: "Check published assignment scores, exam marks, and feedback.",
        href: "/student/grades",
        icon: Award,
      },
      {
        title: "My Attendance",
        description: "View your attendance rate and daily class history.",
        href: "/student/attendance",
        icon: CalendarCheck2,
      }
    );
  }
  const isParent = Boolean(
    user?.has_guardian_links ||
      user?.memberships.some((m) => m.role === "parent" && m.status === "active")
  );
  if (isParent) {
    quickActions.push(
      {
        title: "My Children",
        description: "Switch between your approved linked children across schools.",
        href: "/parent/children",
        icon: HeartHandshake,
      },
      {
        title: "Assignment Grades",
        description: "Review published assignment scores and teacher feedback.",
        href: "/parent/children?tab=grades",
        icon: ClipboardList,
      },
      {
        title: "Quizzes & Exams",
        description: "View published quiz, CA test, and exam assessment results.",
        href: "/parent/children?tab=assessments",
        icon: FileCheck2,
      },
      {
        title: "Attendance",
        description: "Track your child's attendance rate and daily roll call.",
        href: "/parent/children?tab=attendance",
        icon: CalendarCheck2,
      }
    );
  }

  return (
    <PortalShell>
      <div className="space-y-6">
        {/* Clean, Restrained Header Card */}
        <div className="rounded-2xl border border-border bg-card p-6 sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Workspace Overview
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                Welcome back, {user?.full_name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {user?.is_platform_admin
                  ? "Platform Administrator — manage schools and platform operations."
                  : activeMembership
                  ? `${activeMembership.school_name || "Your school"} · ${activeMembership.role.replace("_", " ")}${
                      activeMembership.role === "student" && activeMembership.class_group_name
                        ? ` · ${
                            activeMembership.year_level_name
                              ? `${activeMembership.year_level_name} — `
                              : ""
                          }${activeMembership.class_group_name}`
                        : ""
                    }`
                  : isParent
                  ? `Parent / Guardian · ${user?.approved_children_count ?? 0} approved child${
                      (user?.approved_children_count ?? 0) === 1 ? "" : "ren"
                    } linked`
                  : "Your account is active. Review your school memberships below."}
              </p>
            </div>
            <Badge variant="success" className="w-fit">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Session Verified
            </Badge>
          </div>
        </div>

        {/* Pending approval notice if any */}
        {(pendingMemberships.length > 0 ||
          (user?.pending_guardian_links_count ?? 0) > 0) && (
          <Card className="border-amber-500/30 bg-amber-500/5">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-amber-700 dark:text-amber-300">
                <Clock className="h-4 w-4" />
                Pending School Approval
              </CardTitle>
              <CardDescription>
                {(user?.pending_guardian_links_count ?? 0) > 0
                  ? "One or more parent-child links are awaiting approval from your child's School Administrator before progress records become visible."
                  : "One or more school memberships are awaiting approval from your School Administrator before learning records become visible."}
              </CardDescription>
            </CardHeader>
          </Card>
        )}

        {/* Role-Aware Quick Actions */}
        {quickActions.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="group rounded-2xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/50"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/12 text-primary">
                      <Icon className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="mt-3 font-display text-sm font-bold text-foreground">
                    {action.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {action.description}
                  </p>
                </Link>
              );
            })}
          </div>
        )}

        {/* Account & School Memberships */}
        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-primary" />
                Account Overview
              </CardTitle>
              <CardDescription>
                Authenticated via HttpOnly session cookie and CSRF protection.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="text-muted-foreground">Email</span>
                <span className="font-medium text-foreground">{user?.email}</span>
              </div>
              {user?.is_platform_admin ? (
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <span className="text-muted-foreground">Role</span>
                  <Badge variant="default">Platform Admin</Badge>
                </div>
              ) : activeMembership?.role === "student" ? (
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <span className="text-muted-foreground">Class</span>
                  {activeMembership.class_group_name ? (
                    <Badge variant="default">
                      {activeMembership.year_level_name
                        ? `${activeMembership.year_level_name} — `
                        : ""}
                      {activeMembership.class_group_name}
                    </Badge>
                  ) : (
                    <Badge variant="outline">Not assigned yet</Badge>
                  )}
                </div>
              ) : activeMembership ? (
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <span className="text-muted-foreground">Role</span>
                  <Badge variant="outline" className="capitalize">
                    {activeMembership.role.replace("_", " ")}
                  </Badge>
                </div>
              ) : null}
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Account Status</span>
                <Badge variant="success">Active</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="h-4 w-4 text-primary" />
                School Memberships
              </CardTitle>
              <CardDescription>
                Every membership is strictly scoped to its school.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {user && user.memberships.length > 0 ? (
                <div className="space-y-2.5">
                  {user.memberships.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {m.school_name || m.school_id}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {m.role.replace("_", " ")}
                          {m.role === "student" && m.class_group_name
                            ? ` · ${m.year_level_name ? `${m.year_level_name} — ` : ""}${m.class_group_name}`
                            : ""}
                        </p>
                      </div>
                      <Badge
                        variant={
                          m.status === "active"
                            ? "success"
                            : m.status === "pending"
                            ? "accent"
                            : "outline"
                        }
                      >
                        {m.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">
                  <GraduationCap className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <span>
                    {user?.is_platform_admin
                      ? "Platform Admins manage schools without belonging to school learning records."
                      : "No school memberships linked yet."}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PortalShell>
  );
}
