import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

// Records that the signed-in user accepted the Terms and Conditions and the Privacy
// Policy. Accounts made through Steam skip the registration form, so they land on
// /auth/consent and post here before they can use the account.
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { accepted?: unknown } | null;
  if (body?.accepted !== true) return NextResponse.json({ code: "TERMS_REQUIRED" }, { status: 400 });

  if (!user.termsAcceptedAt) {
    await prisma.user.update({ where: { id: user.id }, data: { termsAcceptedAt: new Date() } });
  }
  return NextResponse.json({ ok: true });
}
