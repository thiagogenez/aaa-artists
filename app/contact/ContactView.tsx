"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import ConciergeForm, { type RosterArtist } from "./concierge/ConciergeForm";

function BackLink({ roster }: { roster: RosterArtist[] }) {
  const name = useSearchParams().get("artist") ?? "";
  const artist = name ? roster.find((a) => a.name === name) : undefined;
  const href = artist ? `/artist/${artist.slug}` : "/artists";
  const label = artist ? `Back to ${artist.name}` : "All Artists";
  return (
    <Link
      href={href}
      className="link-quiet mb-8 inline-flex items-center gap-2 text-xs uppercase tracking-widest"
    >
      <svg
        className="h-3 w-3"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
      </svg>
      {label}
    </Link>
  );
}

function Form({ roster }: { roster: RosterArtist[] }) {
  const requested = (useSearchParams().get("artist") ?? "").trim();
  const preselected = roster.some((artist) => artist.name === requested) ? requested : "";
  return <ConciergeForm roster={roster} preselectedArtist={preselected} />;
}

export default function ContactView({ roster }: { roster: RosterArtist[] }) {
  return (
    <div
      className="min-h-screen px-4 py-20 sm:px-6 sm:py-24"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <div className="mx-auto max-w-5xl">
        <Suspense>
          <BackLink roster={roster} />
        </Suspense>
        <Suspense>
          <Form roster={roster} />
        </Suspense>
      </div>
    </div>
  );
}
