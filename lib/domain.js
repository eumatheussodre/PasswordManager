// Domain matching utilities, shared by the popup and the content script.
//
// We don't ship a full Public Suffix List, so we approximate the "registrable
// domain" with a curated set of common multi-part suffixes. This is enough to
// treat mail.google.com and accounts.google.com as the same site (google.com)
// while keeping bar.com.br from collapsing into just com.br.

const MULTI_PART_SUFFIXES = new Set([
  "com.br", "net.br", "org.br", "gov.br", "edu.br",
  "co.uk", "org.uk", "gov.uk", "ac.uk",
  "com.au", "net.au", "org.au",
  "co.jp", "co.kr", "co.in", "co.nz", "co.za",
  "com.mx", "com.ar", "com.co", "com.pt", "com.tr",
]);

/**
 * Extract a hostname from a possibly-messy URL or bare host string.
 * @param {string} input
 * @returns {string} lowercase hostname, or "" if unparseable
 */
function hostnameOf(input) {
  if (!input) return "";
  const raw = String(input).trim();
  try {
    const withScheme = raw.includes("://") ? raw : "https://" + raw;
    return new URL(withScheme).hostname.toLowerCase();
  } catch {
    // Fall back to stripping any path fragment.
    return raw.replace(/^[a-z]+:\/\//i, "").split("/")[0].toLowerCase();
  }
}

/**
 * Reduce a hostname to its registrable (base) domain.
 * e.g. "accounts.google.com" -> "google.com", "foo.bar.com.br" -> "bar.com.br"
 * @param {string} host
 * @returns {string}
 */
function baseDomain(host) {
  const h = (host || "").replace(/^www\./, "");
  if (!h || h.indexOf(".") === -1) return h; // localhost, single label
  const parts = h.split(".");
  const lastTwo = parts.slice(-2).join(".");
  const lastThree = parts.slice(-3).join(".");
  if (parts.length >= 3 && MULTI_PART_SUFFIXES.has(lastTwo)) {
    return lastThree;
  }
  return lastTwo;
}

/**
 * Do a stored entry's URL and the current page host refer to the same site?
 * @param {string} entryUrl  the URL saved with the credential
 * @param {string} pageHost  the current page hostname
 * @returns {boolean}
 */
function sameSite(entryUrl, pageHost) {
  const a = baseDomain(hostnameOf(entryUrl));
  const b = baseDomain(hostnameOf(pageHost));
  return !!a && !!b && a === b;
}

// Expose on globalThis so it's reachable from popup pages, the content-script
// isolated world (shared across the entry's JS files), and Node tests alike.
globalThis.CofreDomain = { hostnameOf, baseDomain, sameSite };
if (typeof window !== "undefined") window.CofreDomain = globalThis.CofreDomain;
