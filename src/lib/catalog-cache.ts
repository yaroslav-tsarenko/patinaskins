import { revalidateTag } from "next/cache";

/** Tag on every cached storefront read (see db-cache.ts). */
export const CATALOG_TAG = "catalog";

/**
 * Marks the cached storefront reads stale. The next request still gets the cached
 * copy and refreshes it in the background, so the change shows from the request
 * after that. Entries are never dropped: if Postgres is down when the refresh runs,
 * the refresh fails quietly and the storefront keeps serving the last good copy.
 * Safe to call anywhere: outside a Next request (CLI scripts, seeds) or during a
 * render Next refuses to revalidate, and the entries then refresh on their own.
 */
export function invalidateCatalog() {
  try {
    revalidateTag(CATALOG_TAG, "max");
  } catch {
    // Not in a context that can revalidate; the time-based refresh covers it.
  }
}
