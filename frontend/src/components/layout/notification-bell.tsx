"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";

interface NotificationInbox {
  unread_count: number;
  items: Array<{
    id: string;
    title: string;
    body: string;
    link_url: string | null;
    is_read: boolean;
    created_at: string;
  }>;
}

export function NotificationBell() {
  const [open, setOpen] = React.useState(false);
  const queryClient = useQueryClient();

  const inboxQuery = useQuery<NotificationInbox>({
    queryKey: ["me", "notifications"],
    queryFn: () => apiRequest("/me/notifications"),
    refetchInterval: 45000,
  });

  const markReadMutation = useMutation({
    mutationFn: () =>
      apiRequest("/me/notifications/mark-read", { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me", "notifications"] });
    },
  });

  const unread = inboxQuery.data?.unread_count || 0;
  const items = inboxQuery.data?.items || [];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition hover:text-foreground cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-border bg-card p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
            <p className="text-xs font-bold text-foreground">
              Notifications {unread > 0 ? `(${unread})` : ""}
            </p>
            {unread > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[11px]"
                onClick={() => markReadMutation.mutate()}
              >
                <CheckCheck className="h-3 w-3" />
                Mark all read
              </Button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              You&apos;re all caught up!
            </p>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {items.slice(0, 12).map((n) => (
                <Link
                  key={n.id}
                  href={n.link_url || "/dashboard"}
                  onClick={() => setOpen(false)}
                  className={`block rounded-xl border p-2.5 text-xs transition ${
                    n.is_read
                      ? "border-border/50 bg-background/50 text-muted-foreground"
                      : "border-primary/30 bg-primary/8 text-foreground"
                  }`}
                >
                  <p className="font-semibold leading-snug">{n.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] opacity-85">
                    {n.body}
                  </p>
                  <p className="mt-1 text-[10px] opacity-60">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
