/**
 * File: insurance.service.ts
 *
 * Purpose:
 * Core business logic service for hospital TPA (Third Party Administrator) empanelment,
 * cashless pre-authorization, claim progression tracking, and discharge split-billing settlement.
 *
 * Why this file exists:
 * Modern enterprise hospitals rely heavily on cashless insurance settlements with private insurers
 * and government health schemes (e.g. CGHS, PM-JAY, Star Health). This service orchestrates the lifecycle
 * of insurance claims from initial admission pre-authorization through discharge co-pay split billing,
 * ensuring no revenue leakage and total compliance with billing audit rules.
 *
 * Important:
 * - Strict multi-tenancy enforcement: Every query and transaction is scoped to `clinicId`.
 * - Cross-entity verification: Admission, Patient, and Provider IDs must all belong to the current clinic context.
 * - Settle operations seal the claim ledger to prevent post-discharge financial manipulation.
 *
 * Related features:
 * Inpatient (IPD) Admissions, Billing & Invoicing, Nursing Station, Revenue Audit Hub.
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateInsuranceProviderDto } from '../dto/create-insurance-provider.dto';
import { CreateClaimDto } from '../dto/create-claim.dto';
import { UpdateClaimDto } from '../dto/update-claim.dto';
import { SettleClaimDto } from '../dto/settle-claim.dto';

@Injectable()
export class InsuranceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Function: createProvider
   *
   * Why:
   * Empanels an insurance company or TPA organization to the clinic's cashless network.
   *
   * Business rule:
   * Provider names must be unique within a clinic; duplicate registrations are rejected.
   *
   * Important / Constraints:
   * Must never allow unverified third-party registrations without a valid clinic tenant ID.
   *
   * Side effects / Dependencies:
   * Inserts record into `insurance_providers` table.
   */
  async createProvider(clinicId: string, dto: CreateInsuranceProviderDto) {
    const existing = await this.prisma.insuranceProvider.findUnique({
      where: {
        clinicId_name: {
          clinicId,
          name: dto.name.trim(),
        },
      },
    });

    if (existing) {
      throw new ConflictException(
        `Insurance provider or TPA with name "${dto.name}" already exists in this clinic.`,
      );
    }

    return this.prisma.insuranceProvider.create({
      data: {
        clinicId,
        name: dto.name.trim(),
        code: dto.code?.trim().toUpperCase(),
        tpaEmail: dto.tpaEmail?.trim(),
        tpaPortalUrl: dto.tpaPortalUrl?.trim(),
        tollFreeNumber: dto.tollFreeNumber?.trim(),
        isActive: dto.isActive ?? true,
      },
    });
  }

  /**
   * Function: getProviders
   *
   * Why:
   * Lists all empanelled health insurance payers for the clinic along with claim volume metrics.
   *
   * Business rule:
   * Accessible to authorized staff to select valid payers during cashless inpatient onboarding.
   *
   * Important / Constraints:
   * Scoped strictly to the requesting clinic.
   *
   * Side effects / Dependencies:
   * None (read-only query).
   */
  async getProviders(clinicId: string) {
    return this.prisma.insuranceProvider.findMany({
      where: { clinicId },
      include: {
        _count: {
          select: { claims: true },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Function: createClaim
   *
   * Why:
   * Initiates a cashless hospitalisation pre-authorization request for an admitted inpatient.
   *
   * Business rule:
   * The associated admission, patient, and insurance provider must belong to the active clinic.
   * Initial claim status defaults to PRE_AUTH_PENDING.
   *
   * Important / Constraints:
   * Generated claim numbers must be unique within the clinic namespace.
   *
   * Side effects / Dependencies:
   * Inserts record into `insurance_claims` table with initial pending pre-auth state.
   */
  async createClaim(clinicId: string, dto: CreateClaimDto) {
    // 1. Validate Admission context
    const admission = await this.prisma.admission.findFirst({
      where: { id: dto.admissionId, clinicId },
    });
    if (!admission) {
      throw new NotFoundException(
        'Inpatient admission record not found for this clinic.',
      );
    }

    // 2. Validate Patient context
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, clinicId },
    });
    if (!patient) {
      throw new NotFoundException('Patient record not found for this clinic.');
    }

    // 3. Validate Insurance Provider context
    const provider = await this.prisma.insuranceProvider.findFirst({
      where: { id: dto.providerId, clinicId },
    });
    if (!provider) {
      throw new NotFoundException(
        'Empanelled insurance provider not found for this clinic.',
      );
    }
    if (!provider.isActive) {
      throw new BadRequestException(
        'Selected insurance provider is currently marked inactive.',
      );
    }

    // Generate unique human-readable claim number: CLM-<timestamp_suffix>-<random3>
    const claimNumber = `CLM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    return this.prisma.insuranceClaim.create({
      data: {
        clinicId,
        claimNumber,
        admissionId: dto.admissionId,
        patientId: dto.patientId,
        providerId: dto.providerId,
        policyNumber: dto.policyNumber.trim(),
        tpaCardId: dto.tpaCardId?.trim(),
        corporateName: dto.corporateName?.trim(),
        preAuthAmountReq: dto.preAuthAmountReq,
        documentsBundleUrl: dto.documentsBundleUrl?.trim(),
        status: 'PRE_AUTH_PENDING',
        submittedAt: new Date(),
      },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
          },
        },
        provider: {
          select: { id: true, name: true, code: true, tpaEmail: true },
        },
        admission: {
          select: {
            id: true,
            admissionNumber: true,
            status: true,
            bed: {
              select: {
                bedNumber: true,
                room: { select: { roomNumber: true, roomType: true } },
              },
            },
          },
        },
      },
    });
  }

  /**
   * Function: getClaims
   *
   * Why:
   * Fetches the claims roster with optional filters for audit, status monitoring, or bed management.
   *
   * Business rule:
   * Staff can filter claims by lifecycle status, admission, or patient ID.
   *
   * Important / Constraints:
   * Clinic multi-tenancy boundary enforced.
   *
   * Side effects / Dependencies:
   * None (read-only query).
   */
  async getClaims(
    clinicId: string,
    filter?: { status?: string; admissionId?: string; patientId?: string },
  ) {
    const where: any = { clinicId };
    if (filter?.status) {
      where.status = filter.status;
    }
    if (filter?.admissionId) {
      where.admissionId = filter.admissionId;
    }
    if (filter?.patientId) {
      where.patientId = filter.patientId;
    }

    return this.prisma.insuranceClaim.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
          },
        },
        provider: {
          select: {
            id: true,
            name: true,
            code: true,
            tpaEmail: true,
            tollFreeNumber: true,
          },
        },
        admission: {
          select: {
            id: true,
            admissionNumber: true,
            status: true,
            admissionDate: true,
            bed: {
              select: {
                bedNumber: true,
                room: { select: { roomNumber: true, roomType: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Function: getClaimById
   *
   * Why:
   * Retrieves comprehensive claim dossier including patient details, admission ward, and TPA particulars.
   *
   * Business rule:
   * Throws 404 if claim does not exist or does not belong to the clinic.
   *
   * Important / Constraints:
   * Strict clinic multi-tenancy verification.
   *
   * Side effects / Dependencies:
   * None (read-only query).
   */
  async getClaimById(clinicId: string, claimId: string) {
    const claim = await this.prisma.insuranceClaim.findFirst({
      where: { id: claimId, clinicId },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
            gender: true,
            dateOfBirth: true,
          },
        },
        provider: {
          select: {
            id: true,
            name: true,
            code: true,
            tpaEmail: true,
            tpaPortalUrl: true,
            tollFreeNumber: true,
          },
        },
        admission: {
          select: {
            id: true,
            admissionNumber: true,
            status: true,
            admissionDate: true,
            bed: {
              select: {
                bedNumber: true,
                room: { select: { roomNumber: true, roomType: true } },
              },
            },
          },
        },
      },
    });

    if (!claim) {
      throw new NotFoundException(
        `Insurance claim with ID "${claimId}" not found.`,
      );
    }

    return claim;
  }

  /**
   * Function: updateClaim
   *
   * Why:
   * Updates claim progress through intermediate stages: pre-auth approvals, queries, or enhancement submissions.
   *
   * Business rule:
   * Settled claims cannot have their interim pre-auth status overwritten without re-opening audit.
   *
   * Important / Constraints:
   * Must not permit altering a settled claim via this routine; use `settleClaim` for final settlements.
   *
   * Side effects / Dependencies:
   * Updates `insurance_claims` row.
   */
  async updateClaim(clinicId: string, claimId: string, dto: UpdateClaimDto) {
    const claim = await this.prisma.insuranceClaim.findFirst({
      where: { id: claimId, clinicId },
    });

    if (!claim) {
      throw new NotFoundException(
        `Insurance claim with ID "${claimId}" not found.`,
      );
    }

    if (claim.status === 'SETTLED') {
      throw new BadRequestException(
        'Cannot modify an already settled cashless claim.',
      );
    }

    return this.prisma.insuranceClaim.update({
      where: { id: claimId },
      data: {
        status: dto.status ?? claim.status,
        preAuthAmountAppr:
          dto.preAuthAmountAppr !== undefined
            ? dto.preAuthAmountAppr
            : claim.preAuthAmountAppr,
        documentsBundleUrl: dto.documentsBundleUrl ?? claim.documentsBundleUrl,
        deductionReason: dto.deductionReason ?? claim.deductionReason,
      },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
          },
        },
        provider: { select: { id: true, name: true, code: true } },
      },
    });
  }

  /**
   * Function: settleClaim
   *
   * Why:
   * Executes the final cashless settlement at patient discharge, splitting the bill between the insurer and patient co-pay.
   *
   * Business rule:
   * The sum of approvedAmount + coPayAmount + deductionAmount must equal finalClaimAmount (within rounding precision).
   *
   * Important / Constraints:
   * WARNING: Settling a claim seals the financial obligations between clinic, TPA, and patient.
   *
   * Side effects / Dependencies:
   * Updates status to 'SETTLED', stamps settledAt timestamp, and records non-payable deduction justifications.
   */
  async settleClaim(clinicId: string, claimId: string, dto: SettleClaimDto) {
    const claim = await this.prisma.insuranceClaim.findFirst({
      where: { id: claimId, clinicId },
    });

    if (!claim) {
      throw new NotFoundException(
        `Insurance claim with ID "${claimId}" not found.`,
      );
    }

    // WHY: Validate split-billing balance: finalClaimAmount should equal approved + copay + deduction
    const totalSplit = Number(
      (dto.approvedAmount + dto.coPayAmount + dto.deductionAmount).toFixed(2),
    );
    const expectedTotal = Number(dto.finalClaimAmount.toFixed(2));

    if (Math.abs(totalSplit - expectedTotal) > 0.05) {
      throw new BadRequestException(
        `Split-billing reconciliation mismatch: Final Claim (${expectedTotal}) != Approved (${dto.approvedAmount}) + Co-pay (${dto.coPayAmount}) + Deductions (${dto.deductionAmount}).`,
      );
    }

    // WARNING: Sealing claim settlement is irreversible without supervisor override.
    return this.prisma.insuranceClaim.update({
      where: { id: claimId },
      data: {
        status: 'SETTLED',
        finalClaimAmount: dto.finalClaimAmount,
        approvedAmount: dto.approvedAmount,
        coPayAmount: dto.coPayAmount,
        deductionAmount: dto.deductionAmount,
        deductionReason: dto.deductionReason?.trim(),
        settledAt: new Date(),
      },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
          },
        },
        provider: { select: { id: true, name: true, code: true } },
        admission: { select: { id: true, admissionNumber: true } },
      },
    });
  }

  /**
   * Function: getClaimsSummary
   *
   * Why:
   * Calculates real-time TPA performance metrics, outstanding pre-auths, approved values, and co-pay receivables.
   *
   * Business rule:
   * Computes aggregate figures strictly for the active clinic workspace.
   *
   * Important / Constraints:
   * High-performance aggregation for the executive and billing dashboard.
   *
   * Side effects / Dependencies:
   * None (read-only aggregation).
   */
  async getClaimsSummary(clinicId: string) {
    const claims = await this.prisma.insuranceClaim.findMany({
      where: { clinicId },
      select: {
        status: true,
        preAuthAmountReq: true,
        preAuthAmountAppr: true,
        finalClaimAmount: true,
        approvedAmount: true,
        coPayAmount: true,
        deductionAmount: true,
      },
    });

    const totalClaims = claims.length;
    let preAuthPending = 0;
    let preAuthApproved = 0;
    let enhancementRequested = 0;
    let settledClaims = 0;
    let rejectedClaims = 0;
    let totalPreAuthRequested = 0;
    let totalApprovedValue = 0;
    let totalCoPayValue = 0;
    let totalDeductions = 0;

    for (const c of claims) {
      totalPreAuthRequested += c.preAuthAmountReq;
      totalApprovedValue +=
        c.approvedAmount > 0 ? c.approvedAmount : c.preAuthAmountAppr;
      totalCoPayValue += c.coPayAmount;
      totalDeductions += c.deductionAmount;

      if (c.status === 'PRE_AUTH_PENDING') preAuthPending++;
      else if (c.status === 'PRE_AUTH_APPROVED') preAuthApproved++;
      else if (c.status === 'ENHANCEMENT_REQUESTED') enhancementRequested++;
      else if (c.status === 'SETTLED') settledClaims++;
      else if (c.status === 'REJECTED') rejectedClaims++;
    }

    return {
      totalClaims,
      preAuthPending,
      preAuthApproved,
      enhancementRequested,
      settledClaims,
      rejectedClaims,
      totalPreAuthRequested,
      totalApprovedValue,
      totalCoPayValue,
      totalDeductions,
    };
  }
}
