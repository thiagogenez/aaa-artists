"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import ConciergeForm, { type RosterArtist } from "./concierge/ConciergeForm";

function Form({ roster }: { roster: RosterArtist[] }) {
  const requested = (useSearchParams().get("artist") ?? "").trim();
  const preselected = roster.some((artist) => artist.name === requested) ? requested : "";
  return <ConciergeForm roster={roster} preselectedArtist={preselected} />;
}

// The booking header replaces the site navigation here, so the logo is the way back.
export default function ContactView({ roster }: { roster: RosterArtist[] }) {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--bg)" }}>
      <Suspense>
        <Form roster={roster} />
      </Suspense>
    </div>
  );
}
