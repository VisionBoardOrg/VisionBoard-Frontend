import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendVerificationEmail } from "@/lib/email-verification";
import { checkRateLimit, checkRateLimitByKey } from "@/lib/rate-limit";
import { getSafeCallbackUrl } from "@/lib/safe-redirect";

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 1. IP Rate limit: 3 resend attempts per 15 minutes per IP
  const rateLimit = await checkRateLimit(request, "resend-verification", {
    windowMs: 15 * 60 * 1000,
    max: 3,
  });
  if (!rateLimit.allowed && rateLimit.response) {
    return rateLimit.response;
  }

  // 2. Per-user Rate limit: 3 resend attempts per 15 minutes per account
  const userRateLimit = await checkRateLimitByKey(
    `rl:resend-verification:user:${session.user.id}`,
    {
      windowMs: 15 * 60 * 1000,
      max: 3,
    }
  );
  if (!userRateLimit.allowed && userRateLimit.response) {
    return userRateLimit.response;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, name: true, emailVerified: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // OAuth users (Google, etc.) are implicitly verified by their identity provider
    const oauthAccount = await prisma.account.findFirst({
      where: { userId: user.id },
    });

    if (oauthAccount && !user.emailVerified) {
      await prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: new Date() },
      });
      return NextResponse.json(
        { message: "Your email address is verified via OAuth." },
        { status: 200 }
      );
    }

    if (user.emailVerified) {
      return NextResponse.json(
        { message: "Your email address is already verified." },
        { status: 200 }
      );
    }

    const { origin } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const rawCallback =
      (typeof body?.callbackUrl === "string" ? body.callbackUrl : null) ||
      request.cookies.get("vb_pending_invite")?.value;
    const safeCallback = getSafeCallbackUrl(rawCallback, "");

    const result = await sendVerificationEmail({
      userId: user.id,
      email: user.email,
      name: user.name,
      origin,
      callbackUrl: safeCallback || undefined,
    });

    return NextResponse.json({
      success: true,
      message: result.message,
      mode: result.mode,
    });
  } catch (error) {
    console.error("[verify-email/send POST] Error:", error);
    return NextResponse.json(
      { error: "Failed to send verification email. Please try again later." },
      { status: 500 }
    );
  }
}
