import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { InvoicesService } from '../services/invoices.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import { CreateInvoiceDto } from '@clinic-management/validation';

@ApiTags('Invoices')
@ApiBearerAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(private invoicesService: InvoicesService) {}

  @Post()
  @RequirePermissions(Permission.INVOICE_CREATE)
  @ApiOperation({ summary: 'Generate a new billing invoice' })
  @ApiResponse({ status: 201, description: 'Invoice successfully generated.' })
  create(@CurrentUser() user: UserContext, @Body() dto: CreateInvoiceDto) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.invoicesService.create(clinicId, dto);
  }

  @Get()
  @RequirePermissions(Permission.INVOICE_VIEW)
  @ApiOperation({ summary: 'List and filter clinic invoices' })
  @ApiResponse({ status: 200, description: 'List of invoices.' })
  findAll(
    @CurrentUser() user: UserContext,
    @Query('patientId') patientId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.invoicesService.findAll(clinicId, {
      patientId,
      status,
      search,
    });
  }

  @Get(':id')
  @RequirePermissions(Permission.INVOICE_VIEW)
  @ApiOperation({ summary: 'Get single invoice details with payments history' })
  @ApiResponse({ status: 200, description: 'Invoice details found.' })
  findOne(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.invoicesService.findOne(id, clinicId);
  }

  @Patch(':id/cancel')
  @RequirePermissions(Permission.INVOICE_CREATE)
  @ApiOperation({ summary: 'Cancel an invoice' })
  @ApiResponse({ status: 200, description: 'Invoice marked as cancelled.' })
  cancel(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.invoicesService.cancel(id, clinicId);
  }

  @Post(':id/refund')
  @RequirePermissions(Permission.PAYMENT_CREATE)
  @ApiOperation({ summary: 'Process invoice refund' })
  @ApiResponse({ status: 200, description: 'Invoice refunded.' })
  refund(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.invoicesService.refund(id, clinicId);
  }
}
