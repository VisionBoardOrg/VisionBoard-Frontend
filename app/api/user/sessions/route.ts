import { NextRequest, NextResponse } from "next/server";
import { auth, invalidateAuthCache } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * DELETE /api/user/sessions
 *
 * Revokes stored database session rows for the authenticated user (excluding
 * the current session token when using DB-backed sessions) and flushes the
 * server-side auth cache.
 */
export async function DELETE(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const currentToken =
    request.cookies.get("__Secure-authjs.session-token")?.value ??
    request.cookies.get("authjs.session-token")?.value ??
    request.cookies.get("__Secure-next-auth.session-token")?.value ??
    request.cookies.get("next-auth.session-token")?.value ??
    null;

  const result = await prisma.session.deleteMany({
    where: {
      userId: session.user.id,
      ...(currentToken ? { NOT: { sessionToken: currentToken } } : {}),
    },
  });

  invalidateAuthCache(session.user.id);
  return NextResponse.json({ success: true, revokedCount: result.count });
}
