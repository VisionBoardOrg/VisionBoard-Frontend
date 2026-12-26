import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { sendVerificationEmail } from "@/lib/email-verification";
import { syncUserToResend } from "@/lib/resend-sync";
import { getSafeCallbackUrl } from "@/lib/safe-redirect";

const registerSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().trim().toLowerCase().pipe(z.string().email()),
  // Minimum 12 characters with at least one non-alphabetic character
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .max(100)
    .refine(
      (p) => /[^a-zA-Z]/.test(p),
      "Password must contain at least one number or symbol"
    ),
  callbackUrl: z.string().max(512).optional(),
});

export async function POST(request: NextRequest) {
  // Rate limit: 5 registrations per IP per hour.
  // Prevents email quota DoS, DB spam, bcrypt CPU exhaustion, and fake Stripe
  // customer record creation — all exploitable with zero auth required.
  const rl = await checkRateLimit(request, "register", {
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
  });
  if (!rl.allowed) return rl.response!;

  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { name, email, password, callbackUrl } = parsed.data;
    const safeCallback = getSafeCallbackUrl(callbackUrl, "");

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: { name, email, hashedPassword },
      select: { id: true, name: true, email: true },
    });

    // Send verification email in background (preserving pending invite callbackUrl if present)
    const { origin } = new URL(request.url);
    sendVerificationEmail({
      userId: user.id,
      email: user.email,
      name: user.name,
      origin,
      callbackUrl: safeCallback || undefined,
    }).catch((err) => console.error("[register] Failed to dispatch verification email:", err));

    // Sync user to Resend audience in background
    syncUserToResend({
      id: user.id,
      email: user.email,
      name: user.name,
    }).catch((err) => console.error("[register] Failed to sync user to Resend:", err));

    const response = NextResponse.json({ user }, { status: 201 });
    if (safeCallback.startsWith("/invite/")) {
      response.cookies.set("vb_pending_invite", safeCallback, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24,
      });
    }
    return response;
  } catch (err) {
    console.error("[register]", err);
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}
