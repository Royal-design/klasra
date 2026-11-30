"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  CornerDownLeft,
  KeyRound,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface PaletteItem {
  id: string;
  label: string;
  group: "Navigation" | "Account & Preferences";
  keywords?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navItems: Array<{
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
  onOpenChangePassword: () => void;
  onLogout: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  navItems,
  onOpenChangePassword,
  onLogout,
}: CommandPaletteProps) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const items = React.useMemo<PaletteItem[]>(() => {
    const navEntries: PaletteItem[] = navItems.map((item) => ({
      id: `nav-${item.href}`,
      label: item.label,
      group: "Navigation",
      keywords: item.href,
      icon: item.icon,
      onSelect: () => {
        onOpenChange(false);
        router.push(item.href);
      },
    }));

    const isDark = resolvedTheme === "dark";
    const accountEntries: PaletteItem[] = [
      {
        id: "act-settings",
        label: "Profile & Settings",
        group: "Account & Preferences",
        keywords: "account name email profile",
        icon: Settings,
        onSelect: () => {
          onOpenChange(false);
          router.push("/settings");
        },
      },
      {
        id: "act-theme",
        label: isDark ? "Switch to Light Mode" : "Switch to Dark Mode",
        group: "Account & Preferences",
        keywords: "theme appearance dark light mode",
        icon: isDark ? Sun : Moon,
        onSelect: () => {
          setTheme(isDark ? "light" : "dark");
          onOpenChange(false);
        },
      },
      {
        id: "act-password",
        label: "Change Password",
        group: "Account & Preferences",
        keywords: "security password update",
        icon: KeyRound,
        onSelect: () => {
          onOpenChange(false);
          onOpenChangePassword();
        },
      },
      {
        id: "act-logout",
        label: "Sign Out",
        group: "Account & Preferences",
        keywords: "logout exit session",
        icon: LogOut,
        onSelect: () => {
          onOpenChange(false);
          onLogout();
        },
      },
    ];

    return [...navEntries, ...accountEntries];
  }, [navItems, resolvedTheme, router, setTheme, onOpenChange, onOpenChangePassword, onLogout]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        (i.keywords && i.keywords.toLowerCase().includes(q))
    );
  }, [items, query]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((idx) => (filtered.length ? (idx + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((idx) =>
        filtered.length ? (idx - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].onSelect();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg overflow-hidden p-0">
        <DialogTitle className="sr-only">Command Palette</DialogTitle>
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to a page or action..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
          />
          <kbd className="hidden rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No matching pages or actions.
            </p>
          ) : (
            <div className="space-y-1">
              {filtered.map((item, idx) => {
                const Icon = item.icon;
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={cn(
                      "flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors cursor-pointer",
                      isSelected
                        ? "bg-primary/12 text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isSelected ? "text-primary" : "text-muted-foreground"
                        )}
                      />
                      <span className="font-medium">{item.label}</span>
                    </span>
                    <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span>{item.group}</span>
                      {isSelected && <CornerDownLeft className="h-3.5 w-3.5 text-primary" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
