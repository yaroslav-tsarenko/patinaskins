import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConsentView } from "./ConsentView";
import { getSessionUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-next";
import { noindexMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.consent.meta");
  return noindexMetadata(t("title"), t("description"), "/auth/consent");
}

export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNextPath((await searchParams).next, "/account");
  const user = await getSessionUser();
  if (!user) redirect(`/auth/login?next=${encodeURIComponent(next)}`);
  if (user.termsAcceptedAt) redirect(next);
  return <ConsentView next={next} />;
}
