-- CreateTable
CREATE TABLE "revenue_issues" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "issue_type" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "patient_id" TEXT,
    "invoice_id" TEXT,
    "consultation_id" TEXT,
    "lab_order_id" TEXT,
    "appointment_id" TEXT,
    "user_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reason" TEXT,
    "resolution" TEXT,
    "resolved_by_id" TEXT,
    "resolved_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "revenue_issues_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "revenue_issues" ADD CONSTRAINT "revenue_issues_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_issues" ADD CONSTRAINT "revenue_issues_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_issues" ADD CONSTRAINT "revenue_issues_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_issues" ADD CONSTRAINT "revenue_issues_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
