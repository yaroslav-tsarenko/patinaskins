import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { SITE_URL } from "@/lib/brand";
import { activeCatalogRows, activeProductCards, categoryCounts, getCategoryTree } from "@/components/catalog/catalog-query";
import { getHomeData } from "@/components/home/data";
import { loadFeedItems } from "@/lib/feeds/catalog";
import { newArrivalCutoff } from "@/lib/new-arrivals";
import {
  categoryEntries,
  productEntries,
  productSitemapCount,
  sitemapIndexEntries,
  staticPageEntries,
} from "@/lib/seo/sitemap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Keeps a cached copy of every storefront page so the shop still renders if Postgres
// goes down (see src/lib/db-cache.ts). Cached entries are never dropped, only
// refreshed, so visiting each page once a day is enough: fresh pages cost nothing,
// stale ones refresh in the background, and new products get their first entry.

const CONCURRENCY = 6;
const TIME_BUDGET_MS = 270_000;

const EXTRA_PATHS = ["/", "/catalog", "/api/categories", "/api/products/brands", "/sitemap.xml"];

async function collectUrls(): Promise<string[]> {
  const [pages, categories, chunks] = await Promise.all([staticPageEntries(), categoryEntries(), productSitemapCount()]);
  const products = (await Promise.all(Array.from({ length: chunks }, (_, i) => productEntries(i)))).flat();
  const urls = [
    ...EXTRA_PATHS.map((path) => new URL(path, SITE_URL).toString()),
    ...Array.from({ length: chunks }, (_, i) => new URL(`/sitemaps/products-${i + 1}.xml`, SITE_URL).toString()),
    new URL("/sitemaps/pages.xml", SITE_URL).toString(),
    new URL("/sitemaps/categories.xml", SITE_URL).toString(),
    ...pages.map((e) => e.loc),
    ...categories.map((e) => e.loc),
    ...products.map((e) => e.loc),
  ];
  return [...new Set(urls)];
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  try {
    // The whole-catalogue snapshots the per-page reads fall back to.
    await Promise.all([
      activeCatalogRows(),
      activeProductCards(),
      getCategoryTree().then(categoryCounts),
      getHomeData(),
      loadFeedItems(),
      newArrivalCutoff(),
      sitemapIndexEntries(),
    ]);

    const urls = await collectUrls();
    const failed: string[] = [];
    let visited = 0;
    let next = 0;
    const worker = async () => {
      while (next < urls.length && Date.now() - started < TIME_BUDGET_MS) {
        const url = urls[next++];
        try {
          const res = await fetch(url, { headers: { "user-agent": "cache-warmer" }, cache: "no-store" });
          await res.arrayBuffer();
          if (!res.ok && res.status !== 404) failed.push(`${res.status} ${url}`);
        } catch {
          failed.push(`fetch-error ${url}`);
        }
        visited++;
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    return NextResponse.json({ ok: true, total: urls.length, visited, failed: failed.slice(0, 50), ms: Date.now() - started });
  } catch (err) {
    console.error("[warm-cache] failed", err);
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "warm-up failed" }, { status: 500 });
  }
}
