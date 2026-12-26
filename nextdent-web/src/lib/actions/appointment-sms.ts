"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth";
import { OFFICE_ROLES } from "@/lib/roles";
import { previewAppointmentSms, sendAppointmentSms } from "@/lib/appointment-sms";
import { isApptSmsKey, REMINDER_TIMES } from "@/lib/sms-text";

/** The exact text a button in the details panel would send. */
export async function previewSms(id: number, key: string): Promise<{ error?: string; to?: string; body?: string; segments?: number }> {
  await requireUser();
  if (!isApptSmsKey(key)) return { error: "Unknown message." };
  return previewAppointmentSms(id, key);
}

export async function sendSmsNow(id: number, key: string): Promise<{ error?: string }> {
  await requireUser();
  if (!isApptSmsKey(key)) return { error: "Unknown message." };
  try {
    const r = await sendAppointmentSms(id, key);
    revalidatePath("/appointments");
    return r.ok ? {} : { error: `Not sent: ${r.error}` };
  } catch (e) {
    console.error("sendSmsNow failed", e);
    return { error: "Could not send. Check the messages listed here before trying again." };
  }
}

export type SmsSettingsState = { error?: string; savedAt?: number };

export async function saveSmsSettings(_prev: SmsSettingsState, fd: FormData): Promise<SmsSettingsState> {
  const user = await requireRole(...OFFICE_ROLES);
  const time = String(fd.get("smsReminderTime") ?? "");
  if (!REMINDER_TIMES.includes(time)) return { error: "Choose one of the times." };
  const data = { smsConfirm: fd.get("smsConfirm") === "on", smsReminder: fd.get("smsReminder") === "on", smsReminderTime: time };
  try {
    const existing = await prisma.clinicSetting.findFirst({ select: { id: true } });
    if (existing) await prisma.clinicSetting.update({ where: { id: existing.id }, data });
    else await prisma.clinicSetting.create({ data });
    await prisma.auditLog.create({ data: { actorId: user.id, entity: "sms-settings", action: "update", diff: data } });
  } catch (e) {
    console.error("saveSmsSettings failed", e);
    return { error: "Could not save. Please try again." };
  }
  revalidatePath("/settings/sms");
  return { savedAt: Date.now() };
}
