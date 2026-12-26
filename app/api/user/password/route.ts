import { NextRequest, NextResponse } from "next/server";
import { auth, invalidateAuthCache } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { z } from "zod";

const schema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(12, "New password must be at least 12 characters.")
    .max(128, "New password must be at most 128 characters.")
    .refine((pw) => /[A-Za-z]/.test(pw) && /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pw), {
      message: "New password must include at least one letter and one number or symbol.",
    }),
});

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, hashedPassword: true },
  });
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  if (user.hashedPassword) {
    if (!parsed.data.currentPassword) {
      return NextResponse.json(
        { error: "Current password is required to change your password." },
        { status: 400 }
      );
    }
    const valid = await bcrypt.compare(parsed.data.currentPassword, user.hashedPassword);
    if (!valid) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
    }
    const sameAsOld = await bcrypt.compare(parsed.data.newPassword, user.hashedPassword);
    if (sameAsOld) {
      return NextResponse.json(
        { error: "New password must be different from your current password." },
        { status: 400 }
      );
    }
  }

  const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
  await prisma.user.update({
    where: { id: session.user.id },
    data: {
      hashedPassword: newHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  invalidateAuthCache(session.user.id);
  return NextResponse.json({ success: true });
}
