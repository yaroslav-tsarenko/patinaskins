import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CATALOG_TAG } from "@/lib/catalog-cache";

// Storefront reads go through Next's data cache so that page views and crawler
// traffic do not reach Postgres. Neon bills compute for every minute the database
// is awake and only suspends after 5 idle minutes, so an uncached storefront keeps
// it running around the clock and burns the monthly allowance. Cached entries are
// dropped whenever a catalogue row is written (see invalidateCatalog, called from prisma.ts)
// and otherwise refresh every few hours as a backstop.

export const CATALOG_REVALIDATE_SECONDS = 6 * 60 * 60;

// The data cache stores JSON, which would turn Date into string and Prisma.Decimal
// into string. Encode both so cached rows come back exactly as Prisma returned them.
const DATE = "__date";
const DECIMAL = "__decimal";

function encode(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, current) {
    const raw = this[key];
    if (raw instanceof Date) return { [DATE]: raw.getTime() };
    if (Prisma.Decimal.isDecimal(raw)) return { [DECIMAL]: (raw as Prisma.Decimal).toString() };
    if (typeof raw === "bigint") return Number(raw);
    return current;
  });
}

function decode<T>(text: string): T {
  return JSON.parse(text, (_key, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const keys = Object.keys(value);
      if (keys.length === 1 && keys[0] === DATE) return new Date(value[DATE]);
      if (keys.length === 1 && keys[0] === DECIMAL) return new Prisma.Decimal(value[DECIMAL]);
    }
    return value;
  }) as T;
}

/**
 * Wraps a read so its result is served from the data cache. The key is `key` plus
 * the call arguments, so arguments must be JSON-serialisable.
 */
export function cachedQuery<A extends unknown[], R>(
  key: string,
  fn: (...args: A) => Promise<R>,
  revalidate: number = CATALOG_REVALIDATE_SECONDS,
): (...args: A) => Promise<R> {
  const cached = unstable_cache(async (...args: A) => encode(await fn(...args)), ["db", key], {
    tags: [CATALOG_TAG],
    revalidate,
  });
  return async (...args: A) => decode<R>(await cached(...args));
}

// Prisma.Sql is already flattened into its literal parts and bound values, so the
// pair rebuilds the same parameterised query and makes a stable cache key.
const rawQuery = cachedQuery("raw", (strings: string[], values: unknown[]) =>
  prisma.$queryRaw(Prisma.sql(strings, ...(values as Prisma.Sql["values"]))),
);

/** Cached `prisma.$queryRaw` for storefront reads: pass a `Prisma.sql` template. */
export function cachedRaw<T>(query: Prisma.Sql): Promise<T> {
  return rawQuery([...query.strings], [...query.values]) as Promise<T>;
}
