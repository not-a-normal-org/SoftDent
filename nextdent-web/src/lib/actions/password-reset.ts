"use server";

import { createHash, randomBytes } from "crypto";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { emailConfigured, sendEmail } from "@/lib/email";
import { MIN_PASSWORD, RESET_MINUTES } from "@/lib/password-rules";

export type ForgotState = { error?: string; sent?: boolean };
export type ResetState = { error?: string };

const HOUR = 60 * 60 * 1000;
/** Links one account can be sent in an hour, and the whole clinic: Gmail has a daily limit. */
const PER_USER = 3, PER_CLINIC = 30;
/** Every answer takes at least this long, so the wait does not tell whether an account exists. */
const MIN_WAIT_MS = 3000;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Emails a link to every active login with this username or email address. */
async function sendLinks(who: string) {
  // ignoring case is a LIKE in the database, where a typed "%" would match every account
  const same = { equals: who.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  const users = await prisma.user.findMany({
    where: {
      activeStatus: true,
      person: { email: { not: null } },
      OR: [{ username: same }, { person: { email: same } }],
    },
    include: { person: true },
    take: 5,
  });
  for (const u of users) {
    const email = u.person.email?.trim();
    if (!email) continue;
    const since = { createdAt: { gt: new Date(Date.now() - HOUR) } };
    const [mine, all] = await Promise.all([
      prisma.passwordReset.count({ where: { userId: u.id, ...since } }),
      prisma.passwordReset.count({ where: since }),
    ]);
    if (mine >= PER_USER || all >= PER_CLINIC) {
      console.warn("password reset: too many requests in the last hour", { userId: u.id, mine, all });
      continue;
    }

    const token = randomBytes(32).toString("hex");
    await prisma.passwordReset.create({
      data: { userId: u.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000) },
    });
    // The address comes from our own settings, never from the request, which a stranger
    // could forge. The token is after the "#", which browsers do not send: it stays out
    // of the server's logs, and a mail scanner that opens the link does not use it up.
    const link = `${process.env.APP_URL ?? "http://localhost:3300"}/reset-password#${token}`;
    const intro = `Someone asked to reset the NextDent password for the username ${u.username}.`;
    const end = `The link works once, for ${RESET_MINUTES} minutes. If this wasn't you, ignore this email: your password has not changed.`;
    await sendEmail({
      to: email,
      subject: "Reset your NextDent password",
      text: `Hello ${u.person.fullName},\n\n${intro}\n\nChoose a new password here:\n${link}\n\n${end}\n`,
      html: `<p>Hello ${esc(u.person.fullName)},</p><p>${esc(intro)}</p><p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#0d9488;color:#fff;text-decoration:none">Choose a new password</a></p><p style="color:#64748b;font-size:13px">${esc(end)}</p>`,
    });
  }
}

export async function requestPasswordReset(_prev: ForgotState, fd: FormData): Promise<ForgotState> {
  const who = String(fd.get("who") ?? "").trim().slice(0, 200);
  if (!who) return { error: "Enter your username or email." };
  if (!emailConfigured()) return { error: "Reset by email isn't set up yet. Ask the clinic owner to set a new password for you." };

  // The answer is the same whatever happens, or it would tell a stranger which accounts exist.
  await Promise.all([
    sendLinks(who).catch((e) => console.error("password reset email failed", e instanceof Error ? e.message : e)),
    new Promise((r) => setTimeout(r, MIN_WAIT_MS)),
  ]);
  return { sent: true };
}

export async function resetPassword(_prev: ResetState, fd: FormData): Promise<ResetState> {
  const token = String(fd.get("token") ?? "");
  const password = String(fd.get("password") ?? "");
  if (password.length < MIN_PASSWORD) return { error: `Use at least ${MIN_PASSWORD} characters.` };
  if (password.length > 200) return { error: "That password is too long." };
  if (password !== String(fd.get("confirm") ?? "")) return { error: "The two passwords are not the same." };

  const expired = { error: "This link has expired or was already used. Ask for a new one." };
  if (!/^[0-9a-f]{64}$/.test(token)) return expired;
  const now = new Date();
  const usable = { tokenHash: sha256(token), usedAt: null, expiresAt: { gt: now }, user: { activeStatus: true } };
  // checked before the slow hashing, so junk links cost nothing
  if (!(await prisma.passwordReset.findFirst({ where: usable, select: { id: true } }))) return expired;
  const passwordHash = await hashPassword(password);

  const done = await prisma.$transaction(async (tx) => {
    // marked used first, and only one request can: a link never works twice
    const { count } = await tx.passwordReset.updateMany({ where: usable, data: { usedAt: now } });
    if (count !== 1) return false;
    const { userId } = await tx.passwordReset.findUniqueOrThrow({ where: { tokenHash: usable.tokenHash } });
    await tx.user.update({ where: { id: userId }, data: { passwordHash, needsPasswordReset: false } });
    // every device signs in again, and any other link sent earlier stops working
    await tx.session.deleteMany({ where: { userId } });
    await tx.passwordReset.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
    await tx.auditLog.create({ data: { actorId: userId, entity: "auth", action: "password reset" } });
    return true;
  });
  if (!done) return expired;
  redirect("/login?reset=1");
}
