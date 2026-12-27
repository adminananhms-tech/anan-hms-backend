/**
 * File: abdm.controller.ts
 *
 * Purpose:
 * HTTP controller exposing REST endpoints for Ayushman Bharat Digital Mission (ABDM)
 * and HL7 FHIR R4 electronic health record exchange.
 *
 * Why this file exists:
 * Exposes multi-tenant, RBAC-guarded endpoints for registration staff, physicians, and compliance officers
 * to enroll citizens into ABHA, manage consent, and export standardized FHIR bundles.
 *
 * Important:
 * - Multi-tenancy strictly enforced via `getClinicId(user)`.
 * - In accordance with ABDM security guidelines, links and consents are auditable.
 *
 * Related features:
 * ABHA Card Verification, Clinical Records Gateway, NRCeS FHIR Interoperability.
 */

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, UserContext } from '../../types';
import { AbdmService } from '../services/abdm.service';
import { CreateAbhaDto } from '../dto/create-abha.dto';
import { VerifyOtpDto } from '../dto/verify-otp.dto';
import { GenerateFhirDto } from '../dto/generate-fhir.dto';
import { UpdateConsentDto } from '../dto/update-consent.dto';

@ApiTags('ABDM & HL7 FHIR Interoperability')
@ApiBearerAuth()
@Controller('abdm')
export class AbdmController {
  constructor(private readonly abdmService: AbdmService) {}

  /**
   * Function: getClinicId
   *
   * Why:
   * Safely isolates clinic context from authenticated token.
   */
  private getClinicId(user: UserContext): string {
    if (!user.clinicId) {
      throw new BadRequestException(
        'Clinic context is required for ABDM operations.',
      );
    }
    return user.clinicId;
  }

  /**
   * Function: getAbdmSummary
   *
   * Why:
   * Provides aggregate statistics of linked ABHA accounts, KYC verification, and FHIR documents.
   */
  @Get('summary')
  @RequirePermissions(Permission.ABDM_PROFILE_VIEW)
  @ApiOperation({ summary: 'Get ABDM & FHIR summary statistics' })
  @ApiResponse({
    status: 200,
    description: 'Summary counters retrieved successfully',
  })
  async getAbdmSummary(@CurrentUser() user: UserContext) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.getAbdmSummary(clinicId);
  }

  /**
   * Function: getAbhaProfiles
   *
   * Why:
   * Retrieves paginated list of ABHA profiles linked with clinic patients.
   */
  @Get('profiles')
  @RequirePermissions(Permission.ABDM_PROFILE_VIEW)
  @ApiOperation({
    summary: 'List all patient ABHA profiles with optional search',
  })
  @ApiResponse({ status: 200, description: 'Profiles returned successfully' })
  async getAbhaProfiles(
    @CurrentUser() user: UserContext,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.getAbhaProfiles(
      clinicId,
      search,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  /**
   * Function: getAbhaByPatient
   *
   * Why:
   * Fetches the ABHA profile for a specific patient.
   */
  @Get('patient/:patientId')
  @RequirePermissions(Permission.ABDM_PROFILE_VIEW)
  @ApiOperation({ summary: 'Get ABHA profile for a specific patient ID' })
  @ApiResponse({
    status: 200,
    description: 'Profile returned or null if unlinked',
  })
  async getAbhaByPatient(
    @CurrentUser() user: UserContext,
    @Param('patientId') patientId: string,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.getAbhaByPatient(clinicId, patientId);
  }

  /**
   * Function: initiateAbhaEnrollment
   *
   * Why:
   * Triggers ABDM M1 enrollment OTP challenge via Aadhaar or Mobile.
   */
  @Post('enrollment/initiate')
  @RequirePermissions(Permission.ABDM_LINK_MANAGE)
  @ApiOperation({ summary: 'Initiate citizen ABHA registration OTP challenge' })
  @ApiResponse({
    status: 201,
    description: 'OTP challenge initiated successfully',
  })
  async initiateAbhaEnrollment(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateAbhaDto,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.initiateAbhaEnrollment(clinicId, dto, user);
  }

  /**
   * Function: verifyOtpAndLinkAbha
   *
   * Why:
   * Validates OTP and creates permanent 14-digit ABHA card and @abdm address.
   */
  @Post('enrollment/verify-otp/:patientId')
  @RequirePermissions(Permission.ABDM_LINK_MANAGE)
  @ApiOperation({ summary: 'Verify OTP and finalize ABHA linking' })
  @ApiResponse({
    status: 201,
    description: 'ABHA linked and verified successfully',
  })
  async verifyOtpAndLinkAbha(
    @CurrentUser() user: UserContext,
    @Param('patientId') patientId: string,
    @Body() dto: VerifyOtpDto,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.verifyOtpAndLinkAbha(clinicId, patientId, dto);
  }

  /**
   * Function: generateFhirBundle
   *
   * Why:
   * Assembles an HL7 FHIR R4 standardized JSON bundle for the patient encounter.
   */
  @Post('fhir/generate')
  @RequirePermissions(Permission.FHIR_BUNDLE_EXPORT)
  @ApiOperation({ summary: 'Generate and store an HL7 FHIR R4 EHR Bundle' })
  @ApiResponse({
    status: 201,
    description: 'FHIR Bundle generated successfully',
  })
  async generateFhirBundle(
    @CurrentUser() user: UserContext,
    @Body() dto: GenerateFhirDto,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.generateFhirBundle(clinicId, dto, user);
  }

  /**
   * Function: getFhirBundles
   *
   * Why:
   * Lists generated FHIR bundles with optional patient or type filter.
   */
  @Get('fhir/bundles')
  @RequirePermissions(Permission.ABDM_PROFILE_VIEW)
  @ApiOperation({ summary: 'List generated HL7 FHIR bundles' })
  @ApiResponse({ status: 200, description: 'Bundles retrieved successfully' })
  async getFhirBundles(
    @CurrentUser() user: UserContext,
    @Query('patientId') patientId?: string,
    @Query('bundleType') bundleType?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.getFhirBundles(
      clinicId,
      patientId,
      bundleType,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  /**
   * Function: getFhirBundleById
   *
   * Why:
   * Downloads or inspects an individual FHIR bundle JSON.
   */
  @Get('fhir/bundles/:id')
  @RequirePermissions(Permission.ABDM_PROFILE_VIEW)
  @ApiOperation({ summary: 'Get single FHIR Bundle by ID' })
  @ApiResponse({
    status: 200,
    description: 'FHIR Bundle returned successfully',
  })
  async getFhirBundleById(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.getFhirBundleById(clinicId, id);
  }

  /**
   * Function: updateConsentStatus
   *
   * Why:
   * Updates patient-mediated consent for longitudinal record sharing.
   */
  @Patch('consent/:patientId')
  @RequirePermissions(Permission.ABDM_LINK_MANAGE)
  @ApiOperation({ summary: 'Update patient ABDM data sharing consent status' })
  @ApiResponse({
    status: 200,
    description: 'Consent status updated successfully',
  })
  async updateConsentStatus(
    @CurrentUser() user: UserContext,
    @Param('patientId') patientId: string,
    @Body() dto: UpdateConsentDto,
  ) {
    const clinicId = this.getClinicId(user);
    return this.abdmService.updateConsentStatus(clinicId, patientId, dto, user);
  }
}
