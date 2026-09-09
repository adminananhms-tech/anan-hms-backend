-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "duration" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'FOLLOW_UP';

-- AlterTable
ALTER TABLE "doctor_profiles" ADD COLUMN     "breaks" JSONB,
ADD COLUMN     "duration" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "leaves" JSONB,
ADD COLUMN     "max_appointments" INTEGER NOT NULL DEFAULT 1;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
