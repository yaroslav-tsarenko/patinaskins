import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { sanitizeSupplierData } from "@/lib/utils/supplier";
import { invalidateCatalog } from "@/lib/catalog-cache";

// Serverless runtimes open a connection per invocation, so the pooled DATABASE_URL
// is the right one here; DIRECT_URL stays for migrations and the CLI scripts.
const connectionString = process.env.DATABASE_URL || process.env.DIRECT_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL (or DIRECT_URL) must be set to reach Postgres.");
}

const WRITE_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
]);

// Models the storefront never reads through the data cache. Writes to anything else
// (products, categories, pages, homepage content, settings...) drop the cached
// storefront reads so shoppers see the change straight away.
const PRIVATE_MODELS = new Set([
  "User",
  "Address",
  "WishlistItem",
  "Newsletter",
  "ContactMessage",
  "PasswordResetToken",
  "SteamAccount",
  "Order",
  "OrderItem",
  "SihOrder",
  "SihOrderEvent",
  "ImportJob",
  "CatalogSyncRun",
]);

function createPrismaClient() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  }).$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const result = sanitizeSupplierData(await query(args));
          if (WRITE_OPERATIONS.has(operation) && !PRIVATE_MODELS.has(model)) invalidateCatalog();
          return result;
        },
      },
    },
  });
}

const globalForPrisma = globalThis as unknown as { prisma: ReturnType<typeof createPrismaClient> };

export const prisma = globalForPrisma.prisma || createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
