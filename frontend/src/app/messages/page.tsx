"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";

interface Contact {
  user_id: string;
  full_name: string;
  role_label: string;
  school_id: string;
  school_name: string;
}

interface DirectMessage {
  id: string;
  school_id: string;
  sender_user_id: string;
  sender_name: string | null;
  recipient_user_id: string;
  recipient_name: string | null;
  body: string;
  is_read: boolean;
  created_at: string;
}

export default function MessagesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedContact, setSelectedContact] = React.useState<Contact | null>(
    null
  );
  const [draft, setDraft] = React.useState("");

  const contactsQuery = useQuery<Contact[]>({
    queryKey: ["me", "message-contacts"],
    queryFn: () => apiRequest("/me/messages/contacts"),
    enabled: Boolean(user),
  });
  const contacts = contactsQuery.data || [];

  React.useEffect(() => {
    if (!selectedContact && contacts.length > 0) {
      setSelectedContact(contacts[0]);
    }
  }, [contacts, selectedContact]);

  const messagesQuery = useQuery<DirectMessage[]>({
    queryKey: [
      "me",
      "messages",
      selectedContact?.school_id,
      selectedContact?.user_id,
    ],
    queryFn: () =>
      apiRequest(
        `/me/messages?school_id=${selectedContact!.school_id}&peer_user_id=${selectedContact!.user_id}`
      ),
    enabled: Boolean(selectedContact),
    refetchInterval: 15000,
  });

  const sendMutation = useMutation({
    mutationFn: () => {
      if (!selectedContact) throw new Error("No contact selected");
      return apiRequest<DirectMessage>("/me/messages", {
        method: "POST",
        body: JSON.stringify({
          school_id: selectedContact.school_id,
          recipient_user_id: selectedContact.user_id,
          body: draft.trim(),
        }),
      });
    },
    onSuccess: () => {
      setDraft("");
      queryClient.invalidateQueries({
        queryKey: [
          "me",
          "messages",
          selectedContact?.school_id,
          selectedContact?.user_id,
        ],
      });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not send message."
      );
    },
  });

  const messages = messagesQuery.data || [];

  return (
    <PortalShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Audited School Communication
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
            Parent &amp; Teacher Messages
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Direct, school-scoped conversations between approved parents, assigned
            teachers, and school administrators.
          </p>
        </div>

        {contactsQuery.isLoading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading contacts...
          </div>
        ) : contacts.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No messaging contacts available yet"
            description="Approved parents can message their child's assigned teachers and school administrators; teachers can message approved parents and colleagues."
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left Contact List */}
            <div className="space-y-1.5 rounded-2xl border border-border bg-card p-3 lg:col-span-4">
              <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Contacts ({contacts.length})
              </p>
              <div className="max-h-[60vh] space-y-1 overflow-y-auto">
                {contacts.map((c) => {
                  const active =
                    selectedContact?.user_id === c.user_id &&
                    selectedContact?.school_id === c.school_id;
                  return (
                    <button
                      key={`${c.school_id}:${c.user_id}`}
                      type="button"
                      onClick={() => setSelectedContact(c)}
                      className={cn(
                        "w-full rounded-xl border p-2.5 text-left transition cursor-pointer",
                        active
                          ? "border-primary bg-primary/10"
                          : "border-transparent hover:bg-muted/40"
                      )}
                    >
                      <p className="truncate text-xs font-bold text-foreground">
                        {c.full_name}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {c.role_label} · {c.school_name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Conversation Thread */}
            <div className="flex h-[64vh] flex-col rounded-2xl border border-border bg-card lg:col-span-8">
              {selectedContact && (
                <>
                  <div className="flex items-center justify-between border-b border-border px-4 py-3">
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        {selectedContact.full_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {selectedContact.role_label} · {selectedContact.school_name}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px]">
                      Audited Thread
                    </Badge>
                  </div>

                  <div className="flex-1 space-y-3 overflow-y-auto p-4">
                    {messages.length === 0 ? (
                      <p className="py-12 text-center text-xs text-muted-foreground">
                        Start a conversation with {selectedContact.full_name}.
                      </p>
                    ) : (
                      messages.map((m) => {
                        const mine = m.sender_user_id === user?.id;
                        return (
                          <div
                            key={m.id}
                            className={cn(
                              "flex flex-col",
                              mine ? "items-end" : "items-start"
                            )}
                          >
                            <div
                              className={cn(
                                "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm",
                                mine
                                  ? "bg-primary text-primary-foreground"
                                  : "border border-border bg-muted/40 text-foreground"
                              )}
                            >
                              <p className="whitespace-pre-wrap">{m.body}</p>
                            </div>
                            <span className="mt-1 text-[10px] text-muted-foreground">
                              {new Date(m.created_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!draft.trim()) return;
                      sendMutation.mutate();
                    }}
                    className="flex items-center gap-2 border-t border-border p-3"
                  >
                    <Input
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={`Message ${selectedContact.full_name}...`}
                      className="flex-1"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!draft.trim() || sendMutation.isPending}
                    >
                      {sendMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Send
                    </Button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}
