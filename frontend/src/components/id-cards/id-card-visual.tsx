"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";

export interface IdCardData {
  membership_id: string;
  user_id: string;
  card_number: string;
  full_name: string;
  role: string;
  status: string;
  school_id: string;
  school_name: string;
  school_slug: string;
  school_motto?: string;
  brand_color: string;
  logo_url?: string;
  class_group_name?: string | null;
  year_level_name?: string | null;
  verify_url: string;
  issued_at: string;
}

export function IdCardVisual({ card }: { card: IdCardData }) {
  const brand = card.brand_color || "#059669";
  const initials = card.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
  const schoolInitials = card.school_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
  const roleLabel = card.role
    .replace("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=4&data=${encodeURIComponent(
    card.verify_url
  )}`;

  return (
    <div className="break-inside-avoid overflow-hidden rounded-2xl border border-border bg-white text-slate-900 shadow-md print:shadow-none print:border-slate-300">
      {/* Colored School Header */}
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 text-white"
        style={{ backgroundColor: brand }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {card.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.logo_url}
              alt={card.school_name}
              className="h-8 w-8 rounded-lg bg-white/95 object-cover p-0.5"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/20 font-display text-xs font-bold text-white">
              {schoolInitials}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-display text-xs font-bold leading-tight">
              {card.school_name}
            </p>
            {card.school_motto && (
              <p className="truncate text-[10px] text-white/80 italic">
                {card.school_motto}
              </p>
            )}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
          {roleLabel}
        </span>
      </div>

      {/* Card Body */}
      <div className="flex items-center justify-between gap-3 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl font-display text-lg font-bold text-white shadow-sm"
            style={{ backgroundColor: brand }}
          >
            {initials || "U"}
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="truncate font-display text-sm font-bold text-slate-900">
              {card.full_name}
            </p>
            {(card.year_level_name || card.class_group_name) && (
              <p className="truncate text-xs font-medium text-slate-600">
                {[card.year_level_name, card.class_group_name]
                  .filter(Boolean)
                  .join(" — ")}
              </p>
            )}
            <p className="font-mono text-[11px] font-semibold text-slate-500">
              ID: {card.card_number}
            </p>
          </div>
        </div>

        {/* Scannable QR Code */}
        <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-1.5 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrSrc}
            alt={`Verify ${card.full_name}`}
            width={68}
            height={68}
            className="h-[68px] w-[68px]"
          />
        </div>
      </div>

      {/* Footer Strip */}
      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[10px] text-slate-500">
        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
          <ShieldCheck className="h-3 w-3" />
          Scan QR to Verify
        </span>
        <span className="font-mono">
          Issued {new Date(card.issued_at).toLocaleDateString()}
        </span>
      </div>
    </div>
  );
}
