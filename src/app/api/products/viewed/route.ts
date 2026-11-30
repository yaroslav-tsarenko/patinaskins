import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cachedQuery } from "@/lib/db-cache";
import { activeCatalogRows, loadSkinProducts } from "@/components/catalog/catalog-query";

const ID = /^[a-z0-9_]{8,40}$/i;

const liveIds = cachedQuery(
  "catalog:live-ids",
  (ids: string[]) => prisma.product.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true } }),
  { fallback: async (ids) => (await activeCatalogRows()).filter((r) => ids.includes(r.id)).map((r) => ({ id: r.id })) },
);

export async function GET(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => ID.test(id))
    .slice(0, 12);
  if (ids.length === 0) return NextResponse.json({ data: [] });
  const live = await liveIds(ids);
  const allowed = new Set(live.map((p) => p.id));
  const products = await loadSkinProducts(ids.filter((id) => allowed.has(id)));
  return NextResponse.json({ data: products }, { headers: { "Cache-Control": "private, max-age=60" } });
}
