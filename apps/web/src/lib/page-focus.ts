import type { RouteLocationNormalized } from "vue-router";

/**
 * After moving to another page, start keyboard and screen-reader users at its
 * heading (which also reads out the new page) instead of on the link they
 * clicked, which is gone once the old page leaves. Query-only changes
 * (filters, tabs) and the first load keep focus where it is.
 *
 * The router marks a page change; App.vue's page <Transition> calls
 * focusPageStart() once the new page has entered (mode="out-in" keeps the old
 * page in the DOM until then).
 */
let pending = false;

export function markPageChange(to: RouteLocationNormalized, from: RouteLocationNormalized) {
  // App.vue keys the page by route name, so only a name change runs the
  // transition (and its after-enter hook).
  pending = from.matched.length > 0 && to.path !== from.path && to.name !== from.name;
}

export function focusPageStart() {
  if (!pending) return;
  pending = false;
  const main = document.querySelector<HTMLElement>("main");
  if (!main) return;
  const active = document.activeElement;
  // The new page already moved focus somewhere inside it (e.g. autofocus).
  if (active && active !== document.body && main.contains(active)) return;
  const target = main.querySelector<HTMLElement>("h1") ?? main;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}
