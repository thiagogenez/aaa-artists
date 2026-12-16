import type { Page } from "playwright/test";

/** Width sweep ported from the Booking Concierge prototype (#107), shared with the site-wide
 *  sweep (#211). Every 10 px from 320 to 1920: the page must not scroll sideways, controls stay
 *  inside their panel, button labels and names never wrap with room to spare, set times and
 *  labels line up, and a row's actions stay on one line. Returns one line per problem. */
export async function sweepWidths(page: Page, label: string, scope = ".work-area") {
  const problems: string[] = [];
  const restore = page.viewportSize();
  for (let width = 320; width <= 1920; width += 10) {
    await page.setViewportSize({ width, height: 900 });
    // Reduced motion still runs 0.01 ms transitions, so layout settles a frame after a resize.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    );
    const found = await page.evaluate(findLayoutIssues, scope);
    for (const issue of found) problems.push(`${label} @ ${width}px: ${issue}`);
  }
  if (restore) await page.setViewportSize(restore);
  return problems;
}

/** Groups identical problems into one line with the widths where they happen. */
export function summarise(problems: string[]) {
  const widths = new Map<string, string[]>();
  for (const problem of problems) {
    const key = problem.replace(/ @ \d+px/, "");
    widths.set(key, [...(widths.get(key) ?? []), problem.match(/@ (\d+)px/)?.[1] ?? ""]);
  }
  return [...widths].map(
    ([problem, list]) => `${problem} (${list[0]}–${list.at(-1)}px, ${list.length} widths)`
  );
}

function findLayoutIssues(scope: string) {
  const issues: string[] = [];
  const root = document.querySelector(scope);
  if (document.documentElement.scrollWidth > innerWidth) issues.push("page scrolls sideways");
  if (!root) return issues;
  // Count text lines only (icons sit at a different top), merging tops within 6 px.
  const lines = (element: Element) => {
    const tops: number[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const rect of range.getClientRects()) if (rect.width) tops.push(rect.top);
    }
    tops.sort((a, b) => a - b);
    return tops.filter((top, index) => index === 0 || top - tops[index - 1] > 6).length;
  };
  const visible = (element: Element) => (element as HTMLElement).offsetParent !== null;
  const left = (element: Element) => Math.round(element.getBoundingClientRect().left);
  const top = (element: Element) => Math.round(element.getBoundingClientRect().top);

  for (const button of root.querySelectorAll("button"))
    if (visible(button) && lines(button) > 1)
      issues.push(`button wraps: "${button.textContent?.trim()}"`);
  for (const control of root.querySelectorAll("button, select, input")) {
    const panel = control.closest(".panel, .stage-card, .review-section");
    if (!panel || !visible(control)) continue;
    const a = control.getBoundingClientRect();
    const b = panel.getBoundingClientRect();
    if (a.left < b.left - 1 || a.right > b.right + 1)
      issues.push(`spills out: ${control.outerHTML.slice(0, 60)}`);
  }
  for (const card of root.querySelectorAll(".stage-card")) {
    for (const kind of ["start", "length"]) {
      const fields = [...card.querySelectorAll(`[data-set-time="${kind}"]`)];
      if (new Set(fields.map(left)).size > 1) issues.push(`${kind} fields not aligned across rows`);
    }
    for (const label of card.querySelectorAll(".time-input")) {
      const text = label.querySelector("span");
      const field = label.querySelector("input, select");
      if (text && field && left(text) !== left(field))
        issues.push("time label not aligned with its field");
    }
    // Above the phone layout, the summary and any open Set details start under the name.
    const textLeft = (element: Element | null) => {
      if (!element) return -1;
      const range = document.createRange();
      range.selectNodeContents(element);
      return Math.round(range.getClientRects()[0]?.left ?? -1);
    };
    if (innerWidth > 600)
      for (const row of card.querySelectorAll(".stage-artist")) {
        const heading = row.querySelector("h4");
        if (!heading) continue;
        const name = left(heading);
        if (Math.abs(name - textLeft(row.querySelector("[data-set-summary]"))) > 1)
          issues.push("summary not under the name");
        const start = row.querySelector('[data-set-time="start"]');
        if (start && Math.abs(name - left(start)) > 1)
          issues.push("Set details not under the name");
      }
    for (const times of card.querySelectorAll(".set-times")) {
      const start = times.querySelector('[data-set-time="start"]');
      const length = times.querySelector('[data-set-time="length"]');
      if (start && length && top(start) !== top(length))
        issues.push("start and length on different lines");
    }
  }
  for (const part of root.querySelectorAll(".name-part, .summary-part"))
    if (lines(part) > 1) issues.push(`text split mid-name: "${part.textContent}"`);
  for (const controls of root.querySelectorAll(".set-controls")) {
    const tops = [...controls.children].map(top);
    if (new Set(tops).size > 1)
      issues.push(`row buttons split across lines: ${controls.getAttribute("aria-label")}`);
  }
  for (const name of root.querySelectorAll(".stage-artist h4")) {
    const heading = name.closest(".set-artist-heading");
    const row = name.closest(".stage-artist");
    if (!heading || !row) continue;
    // Room = row width minus portraits and gaps; if the name fits there it must not wrap.
    const controls = row.querySelector(".set-controls");
    const sameLine =
      controls &&
      Math.abs(controls.getBoundingClientRect().top - row.getBoundingClientRect().top) < 20;
    const room =
      row.clientWidth -
      (name.getBoundingClientRect().left - row.getBoundingClientRect().left) -
      16 -
      (sameLine && controls ? controls.getBoundingClientRect().width + 12 : 0);
    const probe = name.cloneNode(true) as HTMLElement;
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;width:auto";
    heading.append(probe);
    const natural = probe.getBoundingClientRect().width;
    probe.remove();
    if (natural <= room && lines(name) > 1)
      issues.push(`name wraps with room: "${name.textContent}"`);
  }
  // Roster rows: the genre sits under the name, on the same left edge.
  for (const copy of root.querySelectorAll(".roster-row .artist-copy")) {
    const [name, genre] = [...copy.children];
    if (name && genre && Math.abs(left(name) - left(genre)) > 1)
      issues.push(`roster genre not under the name: "${name.textContent}"`);
  }
  return issues;
}
