import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cachedQuery } from "@/lib/db-cache";
import { mentionsSupplier } from "@/lib/utils/supplier";
import { activeProductCards } from "@/components/catalog/catalog-query";

const searchProducts = cachedQuery(
  "search:suggest",
  (query: string, limit: number) =>
    prisma.product.findMany({
      where: {
        status: "ACTIVE",
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          { sku: { contains: query, mode: "insensitive" } },
          { description: { contains: query, mode: "insensitive" } },
          { brand: { contains: query, mode: "insensitive" } },
        ],
      },
      take: limit,
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        images: { take: 1, orderBy: { sortOrder: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
  {
    // Without the database, match names and SKUs in the cached card snapshot.
    fallback: async (query, limit) => {
      const q = query.toLowerCase();
      return (await activeProductCards())
        .filter((p) => p.name.toLowerCase().includes(q) || Boolean(p.sku?.toLowerCase().includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, limit)
        .map((p) => ({ id: p.id, name: p.name, slug: p.slug, price: p.price, images: p.images }));
    },
  },
);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") || "";
    const requested = Number.parseInt(searchParams.get("limit") ?? "", 10);
    const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 20) : 10;

    if (!query || query.length < 2 || mentionsSupplier(query)) {
      return NextResponse.json([]);
    }

    const products = await searchProducts(query, limit);

    return NextResponse.json(products);
  } catch (error) {
    console.error("Error searching:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
