"use client";

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { School } from "@/lib/types";

function pluralize(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return "";
  if (/(s|x|z|ch|sh)$/i.test(trimmed)) return `${trimmed}es`;
  if (/[^aeiou]y$/i.test(trimmed)) return `${trimmed.slice(0, -1)}ies`;
  return `${trimmed}s`;
}

export interface SchoolTerminology {
  yearLevel: string;
  yearLevelPlural: string;
  term: string;
  termPlural: string;
  classGroup: string;
  classGroupPlural: string;
}

export function useSchoolTerminology(): SchoolTerminology {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const isSchoolAdmin = activeMembership?.role === "school_admin";

  const profileQuery = useQuery<School>({
    queryKey: ["school", schoolId, "profile"],
    queryFn: () => apiRequest<School>(`/schools/${schoolId}/profile`),
    enabled: Boolean(schoolId && isSchoolAdmin),
    staleTime: 5 * 60_000,
  });

  const cfg = profileQuery.data?.terminology_config || {};
  const yearLevel = (cfg.year_level_label || "Year Level").trim();
  const term = (cfg.term_label || "Term").trim();
  const classGroup = (cfg.class_group_label || "Class Group").trim();

  return {
    yearLevel,
    yearLevelPlural: pluralize(yearLevel),
    term,
    termPlural: pluralize(term),
    classGroup,
    classGroupPlural: pluralize(classGroup),
  };
}
