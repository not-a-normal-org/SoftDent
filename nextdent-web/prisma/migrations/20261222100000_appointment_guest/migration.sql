-- Appointments for people who are not registered patients yet: the booking carries a
-- name and phone of its own instead of a patient. Existing rows are not touched.
ALTER TABLE "Appointment" ALTER COLUMN "patientId" DROP NOT NULL,
ADD COLUMN     "guestName" TEXT,
ADD COLUMN     "guestPhone" TEXT;

-- a booking must always say who it is for
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_patient_or_guest"
  CHECK ("patientId" IS NOT NULL OR "guestName" IS NOT NULL);
