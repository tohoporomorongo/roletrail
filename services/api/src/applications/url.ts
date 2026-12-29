const tracking = /^(utm_.+|gclid|fbclid|msclkid|trk|trackingid|refid)$/i;

// Used only to recognize repeated links. The original link is stored unchanged.
export function normalizeUrl(value: string) {
  const url = new URL(value);

  url.protocol = "https:";
  url.hash = "";
  url.hostname = url.hostname.replace(/^www\./, "");

  for (const name of [...url.searchParams.keys()])
    if (tracking.test(name)) url.searchParams.delete(name);

  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";

  return url.href;
}
