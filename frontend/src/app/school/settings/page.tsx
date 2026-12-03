"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Palette,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { School } from "@/lib/types";
import { cn } from "@/lib/utils";

const HERO_PRESETS = [
  { label: "Primary Classroom", url: "/images/primary-classroom.jpg" },
  { label: "Secondary Classroom", url: "/images/hero-classroom.jpg" },
  { label: "Science Lab", url: "/images/science-lab.jpg" },
  { label: "CBT Computer Lab", url: "/images/cbt-computer-lab.jpg" },
  { label: "Campus Library", url: "/images/campus-library.jpg" },
];

const COLOR_PRESETS = [
  "#059669",
  "#2563EB",
  "#7C3AED",
  "#DC2626",
  "#D97706",
  "#0F766E",
  "#1E293B",
];

export default function SchoolSettingsPage() {
  const { activeMembership, refreshUser } = useAuth();
  const schoolId = activeMembership?.school_id;
  const isSchoolAdmin = activeMembership?.role === "school_admin";
  const queryClient = useQueryClient();

  const [schoolName, setSchoolName] = React.useState("");
  const [schoolType, setSchoolType] = React.useState("secondary");
  const [motto, setMotto] = React.useState("");
  const [aboutText, setAboutText] = React.useState("");
  const [admissionsNote, setAdmissionsNote] = React.useState("");
  const [brandColor, setBrandColor] = React.useState("#059669");
  const [logoUrl, setLogoUrl] = React.useState("");
  const [heroImageUrl, setHeroImageUrl] = React.useState("");
  const [galleryImages, setGalleryImages] = React.useState("");
  const [contactEmail, setContactEmail] = React.useState("");
  const [contactPhone, setContactPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [yearLevelLabel, setYearLevelLabel] = React.useState("Year Level");
  const [termLabel, setTermLabel] = React.useState("Term");
  const [classGroupLabel, setClassGroupLabel] = React.useState("Class Group");

  const profileQuery = useQuery<School>({
    queryKey: ["school", schoolId, "profile"],
    queryFn: () => apiRequest<School>(`/schools/${schoolId}/profile`),
    enabled: Boolean(schoolId && isSchoolAdmin),
  });

  React.useEffect(() => {
    const s = profileQuery.data;
    if (!s) return;
    setSchoolName(s.name || "");
    const cfg = s.terminology_config || {};
    setSchoolType(cfg.school_type || "secondary");
    setMotto(cfg.motto || "");
    setAboutText(cfg.about_text || "");
    setAdmissionsNote(cfg.admissions_note || "");
    setBrandColor(cfg.brand_color || "#059669");
    setLogoUrl(cfg.logo_url || "");
    setHeroImageUrl(cfg.hero_image_url || "");
    setGalleryImages(cfg.gallery_images || "");
    setContactEmail(cfg.contact_email || "");
    setContactPhone(cfg.contact_phone || "");
    setAddress(cfg.address || "");
    setYearLevelLabel(cfg.year_level_label || "Year Level");
    setTermLabel(cfg.term_label || "Term");
    setClassGroupLabel(cfg.class_group_label || "Class Group");
  }, [profileQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest<School>(`/schools/${schoolId}/profile`, {
        method: "PATCH",
        body: JSON.stringify({
          name: schoolName.trim(),
          terminology_config: {
            school_type: schoolType,
            motto: motto.trim(),
            about_text: aboutText.trim(),
            admissions_note: admissionsNote.trim(),
            brand_color: brandColor.trim() || "#059669",
            logo_url: logoUrl.trim(),
            hero_image_url: heroImageUrl.trim(),
            gallery_images: galleryImages.trim(),
            contact_email: contactEmail.trim(),
            contact_phone: contactPhone.trim(),
            address: address.trim(),
            year_level_label: yearLevelLabel.trim() || "Year Level",
            term_label: termLabel.trim() || "Term",
            class_group_label: classGroupLabel.trim() || "Class Group",
          },
        }),
      }),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "profile"] });
      await refreshUser();
      toast.success("School profile, branding & landing page saved.");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not save school settings."
      );
    },
  });

  const slug = profileQuery.data?.slug || activeMembership?.school_slug;

  return (
    <PortalShell>
      {!isSchoolAdmin || !schoolId ? (
        <EmptyState
          icon={Building2}
          title="School Administrator access required"
          description="Only School Administrators can update school profile, branding, and terminology settings."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                School Identity, Branding &amp; Public Page
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                School Profile &amp; Landing Page
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Customize your school&apos;s public landing page, Primary/Secondary
                mode, brand colors, campus photos, and terminology.
              </p>
            </div>

            {slug && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/s/${slug}`} target="_blank">
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Public Page (/s/{slug})
                </Link>
              </Button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="grid gap-6 lg:grid-cols-12"
          >
            {/* School Details & Public Copy */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Building2 className="h-4 w-4 text-primary" />
                  School Details &amp; Landing Page Copy
                </CardTitle>
                <CardDescription>
                  Displayed on your public school page, emails, student portal, and
                  digital ID cards.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="sp-name">School name</Label>
                    <Input
                      id="sp-name"
                      required
                      minLength={2}
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sp-type">School category</Label>
                    <SelectField
                      id="sp-type"
                      value={schoolType}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSchoolType(val);
                        if (val === "primary") {
                          setYearLevelLabel("Class");
                          setClassGroupLabel("Arm");
                        } else if (val === "secondary") {
                          setYearLevelLabel("Year Level");
                          setClassGroupLabel("Arm");
                        }
                      }}
                    >
                      <option value="primary">Primary School</option>
                      <option value="secondary">Secondary School</option>
                      <option value="combined">Combined (Primary &amp; Secondary)</option>
                    </SelectField>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sp-motto">School motto</Label>
                  <Input
                    id="sp-motto"
                    placeholder="e.g. Excellence, Character & Service"
                    value={motto}
                    onChange={(e) => setMotto(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sp-about">About our school (Public hero welcome)</Label>
                  <textarea
                    id="sp-about"
                    rows={3}
                    placeholder="Share your school's mission, academic strengths, and campus culture..."
                    value={aboutText}
                    onChange={(e) => setAboutText(e.target.value)}
                    className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sp-adm">Admissions notice (optional)</Label>
                  <Input
                    id="sp-adm"
                    placeholder="e.g. 2026/2027 admissions open for Primary 1–6 and JSS 1–SSS 2."
                    value={admissionsNote}
                    onChange={(e) => setAdmissionsNote(e.target.value)}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="sp-email">Official contact email</Label>
                    <Input
                      id="sp-email"
                      type="email"
                      placeholder="info@school.edu"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sp-phone">Contact phone</Label>
                    <Input
                      id="sp-phone"
                      placeholder="+234 ..."
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sp-address">Campus address</Label>
                  <Input
                    id="sp-address"
                    placeholder="Street, city, state"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Right Column: Branding, Photos & Terminology */}
            <div className="space-y-6 lg:col-span-5">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Palette className="h-4 w-4 text-primary" />
                    Branding &amp; Campus Photos
                  </CardTitle>
                  <CardDescription>
                    Personalize your school&apos;s color, logo, and hero banner photo.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Brand primary color</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {COLOR_PRESETS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setBrandColor(hex)}
                          className={cn(
                            "h-7 w-7 rounded-full border-2 transition cursor-pointer",
                            brandColor.toLowerCase() === hex.toLowerCase()
                              ? "border-foreground scale-110"
                              : "border-transparent"
                          )}
                          style={{ backgroundColor: hex }}
                          aria-label={`Select color ${hex}`}
                        />
                      ))}
                      <Input
                        value={brandColor}
                        onChange={(e) => setBrandColor(e.target.value)}
                        className="h-8 w-24 font-mono text-xs"
                        maxLength={7}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="sp-logo">School logo URL (optional)</Label>
                    <Input
                      id="sp-logo"
                      placeholder="https://... (leave blank for monogram badge)"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5">
                      <ImageIcon className="h-3.5 w-3.5 text-primary" />
                      Hero Banner Photo
                    </Label>
                    <div className="grid grid-cols-3 gap-2">
                      {HERO_PRESETS.map((preset) => {
                        const active = heroImageUrl === preset.url;
                        return (
                          <button
                            key={preset.url}
                            type="button"
                            onClick={() => setHeroImageUrl(preset.url)}
                            className={cn(
                              "group relative overflow-hidden rounded-xl border text-left transition cursor-pointer",
                              active
                                ? "border-primary ring-2 ring-primary/30"
                                : "border-border hover:border-primary/40"
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={preset.url}
                              alt={preset.label}
                              className="aspect-[16/10] w-full object-cover"
                            />
                            <span className="block truncate bg-card px-1.5 py-1 text-[10px] font-medium text-foreground">
                              {preset.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <Input
                      placeholder="Or paste a custom https:// banner image URL"
                      value={heroImageUrl}
                      onChange={(e) => setHeroImageUrl(e.target.value)}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="sp-gallery">
                      Extra gallery image URLs (comma-separated, optional)
                    </Label>
                    <Input
                      id="sp-gallery"
                      placeholder="Leave blank to use default campus gallery"
                      value={galleryImages}
                      onChange={(e) => setGalleryImages(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <SlidersHorizontal className="h-4 w-4 text-primary" />
                    Academic Terminology
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="term-yl" className="text-xs">
                        Level label
                      </Label>
                      <Input
                        id="term-yl"
                        value={yearLevelLabel}
                        onChange={(e) => setYearLevelLabel(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="term-cg" className="text-xs">
                        Arm / Group
                      </Label>
                      <Input
                        id="term-cg"
                        value={classGroupLabel}
                        onChange={(e) => setClassGroupLabel(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="term-t" className="text-xs">
                        Term label
                      </Label>
                      <Input
                        id="term-t"
                        value={termLabel}
                        onChange={(e) => setTermLabel(e.target.value)}
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="mt-2 w-full"
                    disabled={saveMutation.isPending}
                  >
                    {saveMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Save School Profile &amp; Branding
                  </Button>
                </CardContent>
              </Card>
            </div>
          </form>
        </div>
      )}
    </PortalShell>
  );
}
