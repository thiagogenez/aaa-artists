"use client";

// Email input with inline domain completions, extracted unchanged from the previous
// booking form so the Booking Concierge contact step keeps the same behaviour.
import { useId, useState } from "react";

// Common domains used for one inline completion after the visitor starts typing
// the domain. Unlike <datalist>, this never opens an obstructive mobile popup and
// does not replace the browser/OS saved-email autofill supplied by autocomplete.
const EMAIL_DOMAINS = [
  // Global providers
  "gmail.com",
  "outlook.com",
  "hotmail.com",
  "yahoo.com",
  "ymail.com",
  "googlemail.com",
  "icloud.com",
  "me.com",
  "live.com",
  "msn.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "mail.com",
  "zoho.com",
  "fastmail.com",
  "hey.com",
  "tuta.com",
  "tutanota.com",

  // United Kingdom and Ireland
  "hotmail.co.uk",
  "outlook.co.uk",
  "yahoo.co.uk",
  "ymail.co.uk",
  "live.co.uk",
  "btinternet.com",
  "sky.com",
  "virginmedia.com",
  "talktalk.net",
  "ntlworld.com",
  "eircom.net",

  // Germany, Austria and Switzerland
  "gmx.de",
  "gmx.at",
  "gmx.ch",
  "web.de",
  "outlook.de",
  "t-online.de",
  "freenet.de",
  "aon.at",
  "bluewin.ch",

  // France, Benelux, Spain, Portugal and Italy
  "orange.fr",
  "hotmail.fr",
  "outlook.fr",
  "yahoo.fr",
  "free.fr",
  "sfr.fr",
  "laposte.net",
  "wanadoo.fr",
  "ziggo.nl",
  "kpnmail.nl",
  "planet.nl",
  "xs4all.nl",
  "telenet.be",
  "skynet.be",
  "proximus.be",
  "hotmail.es",
  "outlook.es",
  "yahoo.es",
  "orange.es",
  "telefonica.net",
  "sapo.pt",
  "iol.pt",
  "libero.it",
  "virgilio.it",
  "alice.it",
  "hotmail.it",
  "outlook.it",
  "yahoo.it",

  // Nordic countries
  "telia.com",
  "telia.se",
  "bredband.net",
  "online.no",
  "start.no",
  "yousee.dk",
  "mail.dk",
  "elisa.fi",
  "kolumbus.fi",
  "simnet.is",

  // Central and Eastern Europe
  "wp.pl",
  "onet.pl",
  "interia.pl",
  "o2.pl",
  "gazeta.pl",
  "seznam.cz",
  "centrum.cz",
  "azet.sk",
  "zoznam.sk",
  "freemail.hu",
  "citromail.hu",
  "abv.bg",
  "inbox.lv",
  "mail.ee",
  "ukr.net",
  "i.ua",
  "mail.ru",
  "yandex.ru",
  "rambler.ru",

  // United States and Canada
  "comcast.net",
  "att.net",
  "sbcglobal.net",
  "verizon.net",
  "cox.net",
  "charter.net",
  "spectrum.net",
  "rogers.com",
  "bell.net",
  "shaw.ca",
  "videotron.ca",
  "yahoo.ca",

  // Latin America
  "outlook.com.br",
  "hotmail.com.br",
  "yahoo.com.br",
  "uol.com.br",
  "bol.com.br",
  "terra.com.br",
  "globo.com",
  "yahoo.com.ar",
  "yahoo.cl",
  "yahoo.com.co",
  "yahoo.com.mx",
  "yahoo.com.pe",
  "yahoo.com.ve",
  "prodigy.net.mx",

  // Turkey, Israel and Africa
  "hotmail.com.tr",
  "outlook.com.tr",
  "yahoo.com.tr",
  "walla.co.il",
  "yahoo.co.za",
  "mweb.co.za",
  "telkomsa.net",

  // Asia-Pacific
  "yahoo.co.jp",
  "docomo.ne.jp",
  "ezweb.ne.jp",
  "softbank.ne.jp",
  "naver.com",
  "daum.net",
  "hanmail.net",
  "kakao.com",
  "qq.com",
  "163.com",
  "126.com",
  "yeah.net",
  "foxmail.com",
  "sina.com",
  "rediffmail.com",
  "yahoo.co.in",
  "yahoo.in",
  "indiatimes.com",
  "yahoo.com.hk",
  "yahoo.com.tw",
  "yahoo.com.sg",
  "yahoo.com.ph",
  "yahoo.com.my",
  "yahoo.co.id",
  "hotmail.com.au",
  "outlook.com.au",
  "yahoo.com.au",
  "bigpond.com",
  "bigpond.net.au",
  "optusnet.com.au",
  "iinet.net.au",
  "westnet.com.au",
  "internode.on.net",
  "yahoo.co.nz",
  "xtra.co.nz",
];

const VISIBLE_EMAIL_COMPLETIONS = 3;

const REGION_DOMAIN_SUFFIXES: Record<string, string[]> = {
  GB: [".co.uk"],
  BR: [".com.br"],
  MX: [".com.mx"],
  AR: [".com.ar"],
  CO: [".com.co"],
  PE: [".com.pe"],
  VE: [".com.ve"],
  TR: [".com.tr"],
  ZA: [".co.za"],
  JP: [".co.jp", ".ne.jp"],
  IN: [".co.in", ".in"],
  HK: [".com.hk"],
  TW: [".com.tw"],
  SG: [".com.sg"],
  PH: [".com.ph"],
  MY: [".com.my"],
  ID: [".co.id"],
  AU: [".com.au", ".net.au"],
  NZ: [".co.nz"],
  IL: [".co.il"],
};

function browserLocaleRegion(): string {
  if (typeof navigator === "undefined") return "";
  for (const language of navigator.languages) {
    try {
      const region = new Intl.Locale(language).region;
      if (region) return region.toUpperCase();
    } catch {
      // Ignore malformed custom browser locales and try the next preference.
    }
  }
  return "";
}

function domainRegionRank(domain: string, region: string): number {
  if (!region) return domain.endsWith(".com") ? 1 : 2;
  const regionalSuffixes = [...(REGION_DOMAIN_SUFFIXES[region] ?? []), `.${region.toLowerCase()}`];
  if (regionalSuffixes.some((suffix) => domain.endsWith(suffix))) return 0;
  return domain.endsWith(".com") ? 1 : 2;
}

function emailCompletions(value: string, region = ""): Array<{ email: string; domain: string }> {
  if (!value || /\s/.test(value)) return [];
  const firstAt = value.indexOf("@");

  // Wait for the first domain character rather than assuming a provider.
  if (firstAt === -1) return [];
  if (firstAt === 0 || firstAt !== value.lastIndexOf("@")) return [];

  const local = value.slice(0, firstAt);
  const domainPart = value.slice(firstAt + 1).toLowerCase();
  if (!domainPart || EMAIL_DOMAINS.includes(domainPart)) return [];
  return EMAIL_DOMAINS.map((domain, index) => ({ domain, index }))
    .filter(({ domain }) => domain.startsWith(domainPart))
    .sort(
      (first, second) =>
        domainRegionRank(first.domain, region) - domainRegionRank(second.domain, region) ||
        first.index - second.index
    )
    .map(({ domain }) => ({ email: `${local}@${domain}`, domain }));
}

export default function EmailField({
  value,
  onChange,
  onComplete,
  onBlur,
  error,
  regionHint,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & {
  error?: string;
  regionHint?: string;
  onComplete: (email: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [localeRegion] = useState(browserLocaleRegion);
  const suggestionsId = useId();
  const suggestionsStatusId = useId();
  const completions = emailCompletions(
    String(value ?? ""),
    regionHint?.toUpperCase() || localeRegion
  );
  const inheritedDescribedBy = rest["aria-describedby"];
  const describedBy =
    [inheritedDescribedBy, completions.length > 0 ? suggestionsStatusId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  const visibleCompletions = showAll
    ? completions
    : completions.slice(0, VISIBLE_EMAIL_COMPLETIONS);
  const hiddenCompletionCount = completions.length - visibleCompletions.length;
  return (
    <div className="min-w-0">
      <input
        {...rest}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="jane@example.com"
        value={value}
        aria-controls={completions.length > 0 ? suggestionsId : undefined}
        aria-describedby={describedBy}
        onChange={(event) => {
          setShowAll(false);
          onChange?.(event);
        }}
        onBlur={onBlur}
        className="w-full min-w-0 max-w-full border px-4 py-3 text-base outline-none transition-all"
        style={{
          borderColor: error ? "var(--error)" : "var(--border)",
          backgroundColor: "var(--surface)",
          color: "var(--text)",
        }}
      />
      <div>
        {completions.length > 0 && (
          <div
            className="border border-t-0 p-3"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-2)" }}
          >
            <p
              id={suggestionsStatusId}
              className="text-xs font-medium"
              aria-live="polite"
              style={{ color: "var(--text-60)" }}
            >
              Add email domain
            </p>
            <fieldset
              id={suggestionsId}
              className={`mt-2 flex min-w-0 flex-wrap gap-2 border-0 p-0 ${showAll ? "max-h-64 overflow-y-auto overscroll-contain pr-1" : ""}`}
            >
              <legend className="sr-only">Email domain suggestions</legend>
              {visibleCompletions.map((completion, index) => (
                <button
                  key={completion.domain}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setShowAll(false);
                    onComplete(completion.email);
                  }}
                  className="min-h-[44px] cursor-pointer border px-3 py-2 text-sm font-semibold transition-opacity duration-200 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={{
                    borderColor: index === 0 ? "var(--text)" : "var(--border)",
                    backgroundColor: index === 0 ? "var(--text)" : "var(--surface)",
                    color: index === 0 ? "var(--bg)" : "var(--text)",
                  }}
                  aria-label={`Complete email as ${completion.email}`}
                >
                  @{completion.domain}
                </button>
              ))}
              {hiddenCompletionCount > 0 && (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setShowAll(true)}
                  aria-expanded={false}
                  aria-controls={suggestionsId}
                  className="min-h-[44px] cursor-pointer border px-3 py-2 text-sm font-semibold transition-opacity duration-200 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg)",
                    color: "var(--text-60)",
                  }}
                >
                  +{hiddenCompletionCount} more
                </button>
              )}
              {showAll && completions.length > VISIBLE_EMAIL_COMPLETIONS && (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setShowAll(false)}
                  aria-expanded="true"
                  aria-controls={suggestionsId}
                  className="min-h-[44px] cursor-pointer border px-3 py-2 text-sm font-semibold transition-opacity duration-200 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg)",
                    color: "var(--text-60)",
                  }}
                >
                  Show fewer
                </button>
              )}
            </fieldset>
          </div>
        )}
      </div>
    </div>
  );
}
