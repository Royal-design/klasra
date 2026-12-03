"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, ShieldAlert, XCircle } from "lucide-react";
import { KlasraLogo } from "@/components/brand/klasra-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiRequest } from "@/lib/api-client";

interface PublicVerifyIdResponse {
  valid: boolean;
  status: string;
  card_number: string;
  full_name: string;
  role: string;
  school_name: string;
  school_slug: string;
  brand_color: string;
  logo_url: string;
  class_group_name: string | null;
  year_level_name: string | null;
}

export default function VerifyIdPage() {
  const params = useParams<{ id: string }>();
  const membershipId = params?.id || "";

  const { data, isLoading, isError } = useQuery<PublicVerifyIdResponse>({
    queryKey: ["public-verify-id", membershipId],
    queryFn: () =>
      apiRequest(`/public/verify-id/${encodeURIComponent(membershipId)}`),
    enabled: Boolean(membershipId),
    retry: false,
  });

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10">
      <div className="mb-6">
        <Link href="/">
          <KlasraLogo />
        </Link>
      </div>

      <Card className="w-full max-w-md">
        <CardContent className="space-y-5 pt-6 text-center">
          {isLoading ? (
            <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              Verifying school ID card...
            </div>
          ) : isError || !data ? (
            <>
              <XCircle className="mx-auto h-14 w-14 text-destructive" />
              <h1 className="font-display text-xl font-bold text-foreground">
                ID Card Not Found
              </h1>
              <p className="text-sm text-muted-foreground">
                This QR code does not match any active Klasra school membership.
              </p>
            </>
          ) : data.valid ? (
            <>
              <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
              <div>
                <Badge variant="success" className="mb-2 uppercase">
                  Verified Active {data.role.replace("_", " ")}
                </Badge>
                <h1 className="font-display text-2xl font-bold text-foreground">
                  {data.full_name}
                </h1>
                <p className="mt-1 text-sm font-medium text-muted-foreground">
                  {data.school_name}
                </p>
              </div>

              <div className="space-y-2 rounded-2xl border border-border bg-muted/35 p-4 text-left text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Card Number</span>
                  <span className="font-mono font-bold text-foreground">
                    {data.card_number}
                  </span>
                </div>
                {(data.year_level_name || data.class_group_name) && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Class</span>
                    <span className="font-semibold text-foreground">
                      {[data.year_level_name, data.class_group_name]
                        .filter(Boolean)
                        .join(" — ")}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <span className="font-semibold capitalize text-emerald-600 dark:text-emerald-400">
                    {data.status}
                  </span>
                </div>
              </div>

              <Button asChild variant="outline" className="w-full">
                <Link href={`/s/${data.school_slug}`}>
                  Visit {data.school_name} Page
                </Link>
              </Button>
            </>
          ) : (
            <>
              <ShieldAlert className="mx-auto h-14 w-14 text-amber-500" />
              <h1 className="font-display text-xl font-bold text-foreground">
                ID Card Inactive / Revoked
              </h1>
              <p className="text-sm text-muted-foreground">
                {data.full_name} ({data.school_name}) is currently marked as{" "}
                <strong className="uppercase">{data.status}</strong>.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
