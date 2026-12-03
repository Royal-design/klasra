"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Award,
  BookMarked,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck2,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  HeartHandshake,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { KlasraMark } from "@/components/brand/klasra-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { ThemeToggle } from "@/components/theme-toggle";
import { ChangePasswordDialog } from "@/components/layout/change-password-dialog";
import { CommandPalette } from "@/components/layout/command-palette";
import { NotificationBell } from "@/components/layout/notification-bell";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

function SidebarNavLinks({
  navItems,
  pathname,
  onNavigate,
}: {
  navItems: NavItem[];
  pathname: string;
  onNavigate: () => void;
}) {
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab");

  return (
    <>
      {navItems.map((item) => {
        const Icon = item.icon;
        const [itemPath, itemQuery] = item.href.split("?");
        const itemTab = itemQuery
          ? new URLSearchParams(itemQuery).get("tab")
          : null;
        let isActive = false;
        if (itemQuery) {
          isActive = pathname === itemPath && currentTab === itemTab;
        } else if (itemPath === "/parent/children") {
          isActive = pathname === itemPath && !currentTab;
        } else {
          isActive =
            pathname === itemPath ||
            (itemPath !== "/dashboard" && pathname.startsWith(itemPath));
        }
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-primary-foreground shadow-sm shadow-primary/25"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <span className="flex items-center gap-2.5">
              <Icon className="h-4 w-4 shrink-0" />
              {item.label}
            </span>
            {item.badge && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                  isActive
                    ? "bg-primary-foreground/15 text-primary-foreground"
                    : "bg-primary/10 text-primary"
                )}
              >
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </>
  );
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading, activeMembership, setActiveMembershipId, logout } =
    useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [changePwOpen, setChangePwOpen] = React.useState(false);
  const [cmdOpen, setCmdOpen] = React.useState(false);

  React.useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

  const navItems = React.useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
    ];
    if (!user) return items;

    if (user.is_platform_admin) {
      items.push(
        {
          label: "Schools Directory",
          href: "/platform/schools",
          icon: Shield,
          badge: "Platform",
        },
        {
          label: "Platform Admins",
          href: "/platform/admins",
          icon: Users,
          badge: "Platform",
        }
      );
    }

    const role = activeMembership?.role;
    if (role === "school_admin") {
      items.push(
        { label: "Academic Setup", href: "/school/academics", icon: Building2 },
        { label: "Users & Invites", href: "/school/users", icon: Users },
        {
          label: "Guardian Links",
          href: "/school/guardians",
          icon: HeartHandshake,
        },
        {
          label: "ID Cards",
          href: "/school/id-cards",
          icon: CreditCard,
        },
        {
          label: "Report Cards",
          href: "/school/report-cards",
          icon: FileSpreadsheet,
        },
        {
          label: "Timetable",
          href: "/school/timetable",
          icon: Calendar,
        },
        {
          label: "Audit & Promotion",
          href: "/school/audit-and-promotion",
          icon: ShieldCheck,
        },
        {
          label: "School Profile",
          href: "/school/settings",
          icon: SlidersHorizontal,
        }
      );
    } else if (role === "teacher") {
      items.push(
        { label: "My Offerings", href: "/teacher/offerings", icon: BookOpen },
        {
          label: "Assignments & Grading",
          href: "/teacher/assignments",
          icon: ClipboardList,
        },
        {
          label: "Quizzes & Exams",
          href: "/teacher/assessments",
          icon: FileCheck2,
        },
        {
          label: "Attendance",
          href: "/teacher/attendance",
          icon: CalendarCheck2,
        },
        {
          label: "Timetable",
          href: "/timetable",
          icon: Calendar,
        },
        {
          label: "My ID Card",
          href: "/id-card",
          icon: CreditCard,
        }
      );
    } else if (role === "student") {
      items.push(
        { label: "My Classes", href: "/student/classes", icon: BookOpen },
        {
          label: "Quizzes & Exams",
          href: "/student/assessments",
          icon: FileCheck2,
        },
        {
          label: "My Grades",
          href: "/student/grades",
          icon: ClipboardList,
        },
        {
          label: "Report Card",
          href: "/student/report-card",
          icon: FileSpreadsheet,
        },
        {
          label: "My Attendance",
          href: "/student/attendance",
          icon: CalendarCheck2,
        },
        {
          label: "Timetable",
          href: "/timetable",
          icon: Calendar,
        },
        {
          label: "My ID Card",
          href: "/id-card",
          icon: CreditCard,
        }
      );
    }

    const hasParentRole = Boolean(
      user.has_guardian_links ||
        user.memberships.some((m) => m.role === "parent") ||
        role === "parent"
    );
    if (hasParentRole) {
      items.push(
        {
          label: "My Children",
          href: "/parent/children",
          icon: HeartHandshake,
          badge: "Parent",
        },
        {
          label: "Assignment Grades",
          href: "/parent/children?tab=grades",
          icon: ClipboardList,
        },
        {
          label: "Quizzes & Exams",
          href: "/parent/children?tab=assessments",
          icon: FileCheck2,
        },
        {
          label: "Attendance",
          href: "/parent/children?tab=attendance",
          icon: CalendarCheck2,
        }
      );
    }

    if (activeMembership || hasParentRole) {
      items.push({
        label: "Announcements",
        href: "/announcements",
        icon: Megaphone,
      });
    }
    if (activeMembership) {
      items.push(
        { label: "Live Classes", href: "/live-classes", icon: Video },
        { label: "Digital Library", href: "/library", icon: BookMarked }
      );
    }
    if (activeMembership || hasParentRole) {
      items.push({
        label: "Merits & Conduct",
        href: "/behavior",
        icon: Award,
      });
    }
    if (
      role === "school_admin" ||
      role === "teacher" ||
      hasParentRole
    ) {
      items.push({
        label: "Messages",
        href: "/messages",
        icon: MessageSquare,
      });
    }

    return items;
  }, [user, activeMembership]);

  async function handleLogout() {
    await logout();
    toast.success("Signed out cleanly.");
    router.replace("/login");
  }

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
          <p className="text-xs font-semibold text-muted-foreground">
            Loading your workspace...
          </p>
        </div>
      </div>
    );
  }

  const activeMemberships = user.memberships.filter((m) => m.status === "active");
  const isParentOnly = Boolean(
    !user.is_platform_admin && !activeMembership && user.has_guardian_links
  );
  const roleLabel = user.is_platform_admin
    ? "Platform Admin"
    : activeMembership?.role
        ?.replace("_", " ")
        .replace(/\b\w/g, (c) => c.toUpperCase()) ||
      (isParentOnly ? "Parent / Guardian" : "Account");

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center border-b border-border px-5">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex min-w-0 items-center gap-2.5 rounded-lg transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <KlasraMark className="h-8 w-8" />
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold tracking-tight text-foreground">
              Klasra
            </p>
            <p className="truncate text-[11px] font-medium text-muted-foreground">
              {activeMembership?.school_name ||
                (user.is_platform_admin
                  ? "Platform Ops"
                  : isParentOnly
                  ? "Family Portal"
                  : "LMS Portal")}
            </p>
          </div>
        </Link>
      </div>

      {activeMemberships.length > 1 && (
        <div className="border-b border-border px-4 py-3">
          <label
            htmlFor="school-switcher"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Active School
          </label>
          <SelectField
            id="school-switcher"
            value={activeMembership?.id || ""}
            onChange={(e) => setActiveMembershipId(e.target.value)}
            aria-label="Active school"
          >
            {activeMemberships.map((m) => (
              <option key={m.id} value={m.id}>
                {m.school_name || m.school_id} ({m.role})
              </option>
            ))}
          </SelectField>
        </div>
      )}

      <nav className="scrollbar-thin flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <React.Suspense fallback={null}>
          <SidebarNavLinks
            navItems={navItems}
            pathname={pathname}
            onNavigate={() => setMobileOpen(false)}
          />
        </React.Suspense>
      </nav>

      <div className="shrink-0 space-y-1 border-t border-border bg-card p-3">
        <Link
          href="/settings"
          onClick={() => setMobileOpen(false)}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors",
            pathname === "/settings"
              ? "bg-primary/12 text-primary"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <Settings className="h-4 w-4" />
          Profile &amp; Settings
        </Link>
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setChangePwOpen(true);
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
        >
          <KeyRound className="h-4 w-4" />
          Change Password
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar — sticky full viewport height so bottom actions stay fixed */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-border bg-card lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border bg-card shadow-2xl lg:hidden"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close sidebar"
                className="absolute right-3 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-xl lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <Badge variant="default" className="hidden sm:inline-flex">
              {roleLabel}
            </Badge>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground md:inline-flex cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Quick jump...</span>
              <kbd className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                Ctrl K
              </kbd>
            </button>
            <div className="hidden text-right sm:block">
              <p className="text-xs font-bold text-foreground">{user.full_name}</p>
              <p className="text-[11px] text-muted-foreground">{user.email}</p>
            </div>
            <NotificationBell />
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      <ChangePasswordDialog
        open={changePwOpen}
        onOpenChange={setChangePwOpen}
      />
      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        navItems={navItems}
        onOpenChangePassword={() => setChangePwOpen(true)}
        onLogout={handleLogout}
      />
    </div>
  );
}
