import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CATALOG_TAG } from "@/lib/catalog-cache";

// Storefront reads go through Next's data cache for two reasons:
//  - page views and crawler traffic do not reach Postgres, so Neon can suspend
//    (it bills compute for every minute the database is awake);
//  - the storefront keeps working when Postgres is down. Entries are only ever
//    marked stale, never dropped (time-based refresh, and invalidateCatalog which
//    prisma.ts calls on catalogue writes). A stale entry is served at once and
//    refreshed in the background; if that refresh fails, the old copy stays.
// A read with no cache entry at all still needs the database, so reads whose
// arguments vary (ids, slugs, search terms) can pass a fallback that answers from
// a whole-catalogue snapshot instead. /api/cron/warm-cache keeps everything warm.

export const CATALOG_REVALIDATE_SECONDS = 24 * 60 * 60;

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
  options: {
    revalidate?: number;
    /** Answers the same call from other cached data when there is no entry and the read fails. */
    fallback?: (...args: A) => Promise<R>;
  } = {},
): (...args: A) => Promise<R> {
  const read = async (...args: A) => encode(await fn(...args));
  // unstable_cache keys entries by the callback's source text. That text is minified
  // differently in each bundle and each build, so the same read from a page, a route
  // handler or the next deployment would miss the others' entries. Pin it to the key.
  read.toString = () => `db-cache:${key}`;
  const cached = unstable_cache(read, ["db", key], {
    tags: [CATALOG_TAG],
    revalidate: options.revalidate ?? CATALOG_REVALIDATE_SECONDS,
  });
  const { fallback } = options;
  return async (...args: A) => {
    try {
      return decode<R>(await cached(...args));
    } catch (error) {
      if (!fallback) throw error;
      console.error(`[db-cache] ${key}: read failed, answering from the fallback`, error);
      return fallback(...args);
    }
  };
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
