import { useSyncExternalStore } from "react";

export const pages = [
  "overview",
  "applications",
  "resumes",
  "settings",
] as const;

export type Page = (typeof pages)[number];

function subscribe(change: () => void) {
  window.addEventListener("hashchange", change);

  return () => window.removeEventListener("hashchange", change);
}

// Filters live in the address, so links, reload and Back keep the same rows.
export function useRoute() {
  const hash = useSyncExternalStore(subscribe, () => location.hash.slice(1));
  const [path = "", query = ""] = hash.split("?");
  const [section, id] = path.split("/");

  return {
    hash,
    page: pages.find((p) => p === section) ?? "overview",
    id: section === "applications" ? id : undefined,
    query,
  };
}

export function go(
  page: Page,
  query: Record<string, string | undefined> = {},
  replace = false,
) {
  const params = new URLSearchParams();

  for (const [name, value] of Object.entries(query))
    if (value) params.set(name, value);

  const hash = "#" + page + (params.size ? "?" + params : "");

  if (!replace) return void (location.hash = hash);

  history.replaceState(null, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
