# Editing artists & gigs

All artist content lives here — **one YAML file per artist** (e.g. `01-xijaro-pitch.yml`).
YAML is forgiving: no braces, no quoting everything, and you can leave `# comments`.
Artists are listed A–Z by name on every page; the number prefix (`01-`, `02-`, …) only keeps the
folder tidy and does not affect the order.

## Workflow

1. Edit a `.yml` file (or copy one to add a new artist — the next number is fine).
2. Run **`npm run check`** any time to validate — it tells you exactly which file/field
   is wrong before anything breaks.
3. `npm run dev` / `npm run build` automatically regenerates `data/artists.data.json`
   (which the site reads). If the dev server is already running, run `npm run gen:artists`
   to refresh it.

> Quote dates as `"YYYY-MM-DD"`. Keep indentation with 2 spaces.

## Fields

```yaml
name: Xijaro & Pitch          # Display name
# disabled: true              # optional — hides the artist from the whole site
slug: xijaro-pitch            # URL → /artist/xijaro-pitch
genre: Trance / Progressive   # Shown muted above the name
tagline: Melodic trance, built for big rooms
bio: >-                       # Folded block — just write the paragraph
  Xijaro & Pitch are a trance duo known for big, melodic productions…
image: /artists/xijaro-pitch.webp   # Photo under /public
soundProfiles:                # Practical set ranges used by roster discovery
  - style: uplifting-trance   # Stable id from config/artist-discovery.mjs
    bpm:
      min: 136
      max: 142
    moments: [warm-up, peak-time]

socials:                      # all optional
  instagram: https://…
  soundcloud: https://…       # a SoundCloud player appears on the artist page
  facebook: https://…
  spotify: https://…          # a live Spotify player appears (light/dark follows the theme)
  youtube: https://…          # accepted but currently hidden on artist pages
  beatport: https://…         # shown as a social link; never embedded
  website: https://…          # shown as the artist's official website
# spotifyEmbed: https://…     # optional explicit Spotify player URL

gigs:                         # ONE list, oldest → newest; the date decides
  - date: "2025-10-18"        # past date → shown dimmed in the history list
    venue: Privilege
    city: Ibiza
    country: Spain
  - date: "2026-07-04"        # future date → shown as a flyer card
    eventId: asot-festival-2026   # required while the date is today or later
    venue: A State of Trance Festival
    city: Utrecht
    country: Netherlands
    ticketLink: https://…     # optional — links to organiser details
    ticketStatus: available   # optional; only when availability is verified
    flyer: /flyers/asot.webp  # optional — real poster art (omit → auto-generated poster)
```

## Media behaviour

The artist page is audio-first. SoundCloud renders from `socials.soundcloud`; Spotify uses
`spotifyEmbed` when present, otherwise `socials.spotify`, and falls back to a link card when the
URL cannot become a player. When both providers exist, Spotify is first and one named control
switches to SoundCloud. Only one third-party player is mounted at a time.

`socials.youtube` remains accepted so content is not lost, but it is intentionally hidden from
artist pages. `youtubeEmbed` is rejected by `npm run check` because the Listen section no longer
renders video. Beatport remains a social link: it has no reliable artist-level embed or
unauthenticated API suitable for this static site.

## Discovery profiles

`soundProfiles` describes the practical musical ranges an artist can offer in a set. It powers
both the Grid filters and Spectrum view on `/artists`; it is not a claim that every release or
performance stays inside those values.

- Use a style id from `config/artist-discovery.mjs`. Add new visitor-facing styles to that
  shared taxonomy before assigning them to an artist.
- `bpm.min` and `bpm.max` are inclusive whole-number estimates within the site's 120–160 BPM
  spectrum.
- `moments` accepts `opening`, `warm-up`, `peak-time`, and `closing`. These describe musical fit,
  not event billing roles such as headliner or support.
- Give each artist one profile per style. The first profile is the default shown on their card;
  filtering may bring another profile forward.
- Treat the values as editable editorial estimates. Revise them when better public evidence or
  direct artist guidance becomes available.

At desktop `xl` widths, upcoming flyers and Listen share a flexible row. One or two 340px flyer
slots are reserved and the player uses the remaining width; do not restore a fixed 50/50 split or
mount stacked players. Below `xl`, the sections stack. All provider frames remain behind the
shared media-consent state and use `referrerPolicy="no-referrer"`.

## Tips

- **Hiding an artist:** add `disabled: true` near the top of their file and the artist
  disappears from the roster, home page, contact dropdown, and their `/artist/<slug>`
  page stops being built. Remove the line (or set it to `false`) to bring them back —
  nothing else in the file is touched. The build output lists who is disabled.
- **Spotify URL:** in the app, open the artist → Share → Copy link to artist, and paste
  the whole URL (the `?si=…` part is fine — the site extracts the ID).
- **Photos:** drop a `.webp`/`.jpg` in `public/artists/` and point `image:` at it.
- **Flyers:** drop artwork in `public/flyers/` and set `flyer:` on the gig.
- **Dates:** use `YYYY-MM-DD`, or `YYYY-MM` when the exact day is TBC. Month-only dates are not emitted as exact-date event structured data.
- **Shared events:** every future-dated gig needs a stable `eventId`; use the same ID for every artist appearing at that event. Once the date passes the ID may stay — it is simply ignored.
- **Tickets:** omit `ticketStatus` unless availability has been checked. Allowed values are `available`, `sold-out`, and `unavailable`.
- A finished gig moves from "Upcoming" to the past-dates list automatically once its
  date passes — no edit needed. Just keep the list ordered oldest → newest when adding.
