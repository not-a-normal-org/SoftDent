-- AlterTable
ALTER TABLE "ClinicSetting" ADD COLUMN     "smsConfirm" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "smsReminder" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "smsReminderTime" TEXT NOT NULL DEFAULT '21:00';

-- AlterTable
ALTER TABLE "SmsLog" ADD COLUMN     "appointmentId" INTEGER,
ADD COLUMN     "autoKey" TEXT,
ADD COLUMN     "automatic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "forTime" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "SmsLog_autoKey_key" ON "SmsLog"("autoKey");

-- CreateIndex
CREATE INDEX "SmsLog_appointmentId_idx" ON "SmsLog"("appointmentId");

-- AddForeignKey
ALTER TABLE "SmsLog" ADD CONSTRAINT "SmsLog_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
