import { deflateSync, inflateSync } from "node:zlib";
import { expect, test } from "playwright/test";
import { seedMediaConsent } from "./helpers";

/** Keeps the first `height` rows of an 8-bit PNG. Each row's filter only looks at rows above
 *  it, so the leading rows stay valid without decoding a pixel. */
function cropPngRows(png: Buffer, height: number): Buffer {
  const chunks: { type: string; data: Buffer }[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    chunks.push({
      type: png.toString("latin1", at + 4, at + 8),
      data: png.subarray(at + 8, at + 8 + length),
    });
    at += 12 + length;
  }
  const header = Buffer.from(chunks[0].data);
  const width = header.readUInt32BE(0);
  if (height >= header.readUInt32BE(4)) return png;
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[header[9]] ?? 4;
  header.writeUInt32BE(height, 4);
  const pixels = inflateSync(
    Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data))
  );
  const kept = deflateSync(pixels.subarray(0, height * (1 + width * channels * (header[8] / 8))));
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  return Buffer.concat([
    png.subarray(0, 8),
    chunk("IHDR", header),
    chunk("IDAT", kept),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function crc32(data: Buffer): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/**
 * Visual regression baseline — "does the site still look like itself?"
 *
 * The rest of the suite asserts behaviour: a button exists, a dialog closes, a
 * form submits. None of that notices a layout quietly breaking, a colour token
 * resolving to the wrong value, or a section collapsing on one viewport. This
 * spec is the characterisation test that does.
 *
 * The baseline is captured from a **clean build of the deployed `main`**, not from
 * whatever is in the working tree, so it describes the site as it is in production
 * rather than as it happens to be mid-change:
 *
 *   npm run test:visual                                compare the working tree
 *   npm run test:visual -- --update-snapshots          accept the current look
 *
 * Re-capturing from `main` rather than accepting the working tree is a worktree
 * recipe, written out in docs/local-testing.md.
 *
 * Accepting a diff is a decision. The PR should say which screenshots changed and
 * why they are supposed to look different.
 *
 * Third-party frames are never loaded (consent stays denied), and every animation
 * is disabled, so the images are deterministic rather than a race.
 */
const ROUTES: { name: string; path: string; ready?: string }[] = [
  { name: "home", path: "/" },
  { name: "artists", path: "/artists" },
  { name: "artist-detail", path: "/artist/xijaro-pitch" },
  // The booking form mounts after hydration because its draft lives in localStorage.
  { name: "contact", path: "/contact", ready: "form.work-area" },
  { name: "about", path: "/about" },
  { name: "privacy", path: "/privacy" },
  { name: "not-found", path: "/this-route-does-not-exist" },
];

for (const theme of ["light", "dark"] as const) {
  for (const route of ROUTES) {
    test(`${route.name} looks unchanged in ${theme}`, async ({ page }) => {
      // Consent denied keeps every third-party frame out of the screenshot; a
      // SoundCloud player would make the image depend on someone else's server.
      await seedMediaConsent(page, "denied");
      await page.addInitScript((value) => {
        window.localStorage.setItem("aaa-theme", value);
      }, theme);

      await page.goto(route.path);
      await page.waitForLoadState("networkidle");
      if (route.ready) await page.locator(route.ready).waitFor();
      // The seeded choice is read from localStorage only after hydration, and every consent
      // consumer re-renders at once: the privacy and artist copy shrinks 18-20 px, and the
      // footer gains its Media preferences button (0.5 px). The footer button is on every page,
      // so it marks that re-render; capturing earlier made pages taller on some runs.
      // The booking page has no footer and no consent copy.
      if (await page.locator("footer").count())
        await page.locator("footer").getByRole("button", { name: "Media preferences" }).waitFor();

      // Freeze everything that moves. Without this the screenshot races the
      // scroll reveal, the image fade and the skeleton sweep.
      await page.addStyleTag({
        content: `*, *::before, *::after {
          animation: none !important;
          transition: none !important;
          caret-color: transparent !important;
        }
        html { scroll-behavior: auto !important; }`,
      });
      await page.evaluate(() => document.fonts.ready);
      // Let layout settle after the style change and the fonts. WebKit 1.66's full-page
      // capture on the 2x tablet sometimes came out 1 px taller for the same, unchanged page,
      // and a clip does not apply to it, so the image is cut to the document's own height,
      // rounded to the nearest pixel, after capture.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      );
      const height = await page.evaluate(() =>
        Math.round(document.documentElement.getBoundingClientRect().height)
      );
      const image = await page.screenshot({
        fullPage: true,
        animations: "disabled",
        caret: "hide",
        scale: "css",
      });

      expect(cropPngRows(image, height)).toMatchSnapshot(`${route.name}-${theme}.png`, {
        // Sub-pixel text rendering differs slightly between runs on the same
        // machine; this tolerates that without hiding a real layout change.
        maxDiffPixelRatio: 0.01,
      });
    });
  }
}
