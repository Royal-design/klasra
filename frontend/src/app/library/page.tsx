"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookMarked,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { PaginatedResponse } from "@/lib/types";

interface LibraryResource {
  id: string;
  school_id: string;
  title: string;
  category: string;
  subject_label: string | null;
  level_label: string | null;
  resource_url: string;
  description: string | null;
  author_name: string | null;
  created_at: string;
}

export default function DigitalLibraryPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const canManage =
    activeMembership?.role === "school_admin" ||
    activeMembership?.role === "teacher";
  const queryClient = useQueryClient();

  const [category, setCategory] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  const [title, setTitle] = React.useState("");
  const [newCat, setNewCat] = React.useState("past_question");
  const [subjectLabel, setSubjectLabel] = React.useState("");
  const [levelLabel, setLevelLabel] = React.useState("");
  const [resourceUrl, setResourceUrl] = React.useState("");
  const [description, setDescription] = React.useState("");

  const query = useQuery<PaginatedResponse<LibraryResource>>({
    queryKey: ["me", "library", category, search, page],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), page_size: "24" });
      if (category) p.set("category", category);
      if (search.trim()) p.set("q", search.trim());
      return apiRequest(`/me/library?${p.toString()}`);
    },
    enabled: Boolean(activeMembership),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/library`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          category: newCat,
          subject_label: subjectLabel.trim() || null,
          level_label: levelLabel.trim() || null,
          resource_url: resourceUrl.trim(),
          description: description.trim() || null,
        }),
      }),
    onSuccess: () => {
      toast.success("Resource added to Digital Library.");
      setTitle("");
      setResourceUrl("");
      setDescription("");
      queryClient.invalidateQueries({ queryKey: ["me", "library"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not add resource."
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/schools/${schoolId}/library/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Resource removed.");
      queryClient.invalidateQueries({ queryKey: ["me", "library"] });
    },
  });

  const items = query.data?.items || [];

  return (
    <PortalShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            School Repository
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
            Digital Library &amp; Past Questions
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse WAEC, NECO, BECE, IGCSE past papers, e-books, revision notes,
            and study links shared by your school.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search past questions, subjects, e-books..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="h-9 pl-8 text-xs"
            />
          </div>
          <SelectField
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="h-9 w-44 text-xs"
          >
            <option value="">All Categories</option>
            <option value="past_question">Past Questions</option>
            <option value="ebook">E-Books</option>
            <option value="notes">Revision Notes</option>
            <option value="video">Study Videos</option>
          </SelectField>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {canManage && schoolId && (
            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle className="text-base">Add Library Resource</CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createMutation.mutate();
                  }}
                  className="space-y-3"
                >
                  <div className="space-y-1">
                    <Label>Title</Label>
                    <Input
                      required
                      placeholder="e.g. WAEC Mathematics 2024 Paper 1"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Category</Label>
                    <SelectField
                      value={newCat}
                      onChange={(e) => setNewCat(e.target.value)}
                    >
                      <option value="past_question">Past Question</option>
                      <option value="ebook">E-Book</option>
                      <option value="notes">Revision Notes</option>
                      <option value="video">Study Video</option>
                    </SelectField>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label>Subject</Label>
                      <Input
                        placeholder="e.g. Physics"
                        value={subjectLabel}
                        onChange={(e) => setSubjectLabel(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Level</Label>
                      <Input
                        placeholder="e.g. SSS 3"
                        value={levelLabel}
                        onChange={(e) => setLevelLabel(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Resource URL (https://)</Label>
                    <Input
                      required
                      type="url"
                      placeholder="https://..."
                      value={resourceUrl}
                      onChange={(e) => setResourceUrl(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Description (optional)</Label>
                    <Input
                      placeholder="Brief study note..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                    <Plus className="h-4 w-4" />
                    Add to Library
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div className={canManage && schoolId ? "lg:col-span-8 space-y-3" : "lg:col-span-12 space-y-3"}>
            {query.isLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading library...
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={BookMarked}
                title="No library resources yet"
                description="Teachers and admins can add past exam papers, e-books, and study guides here."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((r) => (
                  <Card key={r.id}>
                    <CardContent className="space-y-2.5 pt-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="secondary" className="capitalize text-[10px]">
                            {r.category.replace("_", " ")}
                          </Badge>
                          {r.subject_label && (
                            <Badge variant="outline" className="text-[10px]">
                              {r.subject_label}
                            </Badge>
                          )}
                          {r.level_label && (
                            <Badge variant="outline" className="text-[10px]">
                              {r.level_label}
                            </Badge>
                          )}
                        </div>
                        {canManage && schoolId && (
                          <button
                            type="button"
                            onClick={() => deleteMutation.mutate(r.id)}
                            className="text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <h3 className="font-display text-sm font-bold text-foreground">
                        {r.title}
                      </h3>
                      {r.description && (
                        <p className="text-xs text-muted-foreground">
                          {r.description}
                        </p>
                      )}
                      <Button asChild size="sm" variant="outline" className="w-full">
                        <a
                          href={r.resource_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open Resource
                        </a>
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
            <PaginationBar meta={query.data?.meta} onPageChange={setPage} />
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
