import { revalidateTag } from "next/cache";

/** Tag on every cached storefront read (see db-cache.ts). */
export const CATALOG_TAG = "catalog";

/**
 * Drops the cached storefront reads so the next request reads Postgres again.
 * Safe to call anywhere: outside a Next request (CLI scripts, seeds) or during a
 * render Next refuses to revalidate, and the entries then expire on their own.
 */
export function invalidateCatalog() {
  try {
    revalidateTag(CATALOG_TAG, { expire: 0 });
  } catch {
    // Not in a context that can revalidate; the time-based expiry covers it.
  }
}
