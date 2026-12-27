/**
 * File: pharmacy.controller.ts
 *
 * Purpose:
 * HTTP REST endpoints for the Hospital Pharmacy and Inventory Management module.
 *
 * Why this file exists:
 * Exposes secure, multi-tenant, RBAC-guarded endpoints for formulary maintenance,
 * batch inwarding, FEFO stock auditing, doctor prescription streaming, and counter dispensing.
 *
 * Important:
 * - Protected by JwtAuthGuard, ClinicContextGuard, and PermissionsGuard.
 * - Extracts `clinicId` and `user.id` from authenticated token context.
 *
 * Related features:
 * Web Pharmacy Portal, Mobile Nurse Bedside Dispense, Billing Ledger
 */

import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PharmacyService } from '../services/pharmacy.service';
import { CreatePharmacyItemDto } from '../dto/create-pharmacy-item.dto';
import { CreateBatchDto } from '../dto/create-batch.dto';
import { CreateSupplierDto } from '../dto/create-supplier.dto';
import { CreateDispenseDto } from '../dto/create-dispense.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, UserContext } from '../../types';

@ApiTags('Pharmacy')
@ApiBearerAuth()
@Controller('pharmacy')
export class PharmacyController {
  constructor(private readonly pharmacyService: PharmacyService) {}

  private getClinicId(user: UserContext): string {
    if (!user.clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }
    return user.clinicId;
  }

  /**
   * Function: getItems
   *
   * Why:
   * Retrieves all items in the clinic's formulary with live stock aggregation and reorder alerts.
   *
   * Business rule:
   * Requires `PHARMACY_VIEW` permission.
   */
  @Get('items')
  @ApiOperation({ summary: 'Get pharmacy items with aggregated stock' })
  @ApiResponse({ status: 200, description: 'List of items in the formulary' })
  @RequirePermissions(Permission.PHARMACY_VIEW)
  async getItems(
    @CurrentUser() user: UserContext,
    @Query('search') search?: string,
    @Query('category') category?: string,
  ) {
    return this.pharmacyService.getItems(
      this.getClinicId(user),
      search,
      category,
    );
  }

  /**
   * Function: createItem
   *
   * Why:
   * Adds a new pharmaceutical or consumable molecule to the formulary.
   *
   * Business rule:
   * Requires `PHARMACY_INVENTORY_MANAGE` permission.
   */
  @Post('items')
  @ApiOperation({ summary: 'Create new pharmacy item' })
  @ApiResponse({ status: 201, description: 'Item created successfully' })
  @RequirePermissions(Permission.PHARMACY_INVENTORY_MANAGE)
  async createItem(
    @CurrentUser() user: UserContext,
    @Body() dto: CreatePharmacyItemDto,
  ) {
    return this.pharmacyService.createItem(this.getClinicId(user), dto);
  }

  /**
   * Function: getBatches
   *
   * Why:
   * Lists physical medicine batches sorted by FEFO with real-time expiry calculations.
   *
   * Business rule:
   * Requires `PHARMACY_VIEW` permission.
   */
  @Get('batches')
  @ApiOperation({ summary: 'Get batches ordered by FEFO' })
  @ApiResponse({
    status: 200,
    description: 'List of batches with expiry flags',
  })
  @RequirePermissions(Permission.PHARMACY_VIEW)
  async getBatches(
    @CurrentUser() user: UserContext,
    @Query('itemId') itemId?: string,
    @Query('status') status?: 'all' | 'active' | 'expiring_soon' | 'expired',
  ) {
    return this.pharmacyService.getBatches(
      this.getClinicId(user),
      itemId,
      status,
    );
  }

  /**
   * Function: createBatch
   *
   * Why:
   * Inwards newly purchased stock batches with pricing and expiry dates (GRN).
   *
   * Business rule:
   * Requires `PHARMACY_INVENTORY_MANAGE` permission.
   */
  @Post('batches')
  @ApiOperation({ summary: 'Inward a new stock batch' })
  @ApiResponse({ status: 201, description: 'Batch created successfully' })
  @RequirePermissions(Permission.PHARMACY_INVENTORY_MANAGE)
  async createBatch(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateBatchDto,
  ) {
    return this.pharmacyService.createBatch(this.getClinicId(user), dto);
  }

  /**
   * Function: getSuppliers
   *
   * Why:
   * Lists all pharmaceutical wholesale vendors.
   *
   * Business rule:
   * Requires `PHARMACY_VIEW` permission.
   */
  @Get('suppliers')
  @ApiOperation({ summary: 'List pharmaceutical suppliers' })
  @ApiResponse({ status: 200, description: 'List of suppliers' })
  @RequirePermissions(Permission.PHARMACY_VIEW)
  async getSuppliers(@CurrentUser() user: UserContext) {
    return this.pharmacyService.getSuppliers(this.getClinicId(user));
  }

  /**
   * Function: createSupplier
   *
   * Why:
   * Registers a new drug supplier with DL number and GSTIN.
   *
   * Business rule:
   * Requires `PHARMACY_PURCHASE_ORDER` permission.
   */
  @Post('suppliers')
  @ApiOperation({ summary: 'Register a pharmaceutical supplier' })
  @ApiResponse({ status: 201, description: 'Supplier registered' })
  @RequirePermissions(Permission.PHARMACY_PURCHASE_ORDER)
  async createSupplier(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateSupplierDto,
  ) {
    return this.pharmacyService.createSupplier(this.getClinicId(user), dto);
  }

  /**
   * Function: dispense
   *
   * Why:
   * Executes atomic medication dispensing with FEFO stock deduction and invoice linkage.
   *
   * Business rule:
   * Requires `PHARMACY_DISPENSE` permission.
   */
  @Post('dispense')
  @ApiOperation({
    summary: 'Dispense medication with atomic FEFO stock deduction',
  })
  @ApiResponse({ status: 201, description: 'Medication dispensed' })
  @RequirePermissions(Permission.PHARMACY_DISPENSE)
  async dispense(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateDispenseDto,
  ) {
    return this.pharmacyService.dispense(this.getClinicId(user), user.id, dto);
  }

  /**
   * Function: getDispenses
   *
   * Why:
   * Retrieves past dispensations for billing audits and regulatory inspection.
   *
   * Business rule:
   * Requires `PHARMACY_VIEW` permission.
   */
  @Get('dispenses')
  @ApiOperation({ summary: 'List past dispensations' })
  @ApiResponse({ status: 200, description: 'List of dispensations' })
  @RequirePermissions(Permission.PHARMACY_VIEW)
  async getDispenses(
    @CurrentUser() user: UserContext,
    @Query('limit') limit?: string,
  ) {
    return this.pharmacyService.getDispenses(
      this.getClinicId(user),
      limit ? parseInt(limit, 10) : 50,
    );
  }

  /**
   * Function: getPrescriptionQueue
   *
   * Why:
   * Returns completed doctor e-prescriptions awaiting fulfillment at the pharmacy counter.
   *
   * Business rule:
   * Requires `PHARMACY_VIEW` permission.
   */
  @Get('prescriptions-queue')
  @ApiOperation({ summary: 'Get doctor prescription queue for dispensing' })
  @ApiResponse({ status: 200, description: 'Prescriptions queue' })
  @RequirePermissions(Permission.PHARMACY_VIEW)
  async getPrescriptionQueue(@CurrentUser() user: UserContext) {
    return this.pharmacyService.getPrescriptionQueue(this.getClinicId(user));
  }
}
