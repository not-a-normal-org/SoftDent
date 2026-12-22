-- The doctor's own text for the top right corner of a pre-printed prescription. Null
-- means "use the name, degree, designation and BMDC number". Existing rows are not touched.
ALTER TABLE "Doctor" ADD COLUMN     "rxHeader" TEXT;
