import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PaymentsService } from '../services/payments.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  CreatePaymentDto,
  VerifyPaymentDto,
} from '@clinic-management/validation';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private paymentsService: PaymentsService) {}

  @Post(':invoiceId')
  @ApiBearerAuth()
  @RequirePermissions(Permission.PAYMENT_CREATE)
  @ApiOperation({ summary: 'Record a manual cash/card/UPI payment' })
  @ApiResponse({ status: 201, description: 'Payment recorded.' })
  create(
    @Param('invoiceId') invoiceId: string,
    @CurrentUser() user: UserContext,
    @Body() dto: CreatePaymentDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.paymentsService.create(clinicId, invoiceId, dto);
  }

  @Post(':invoiceId/initiate')
  @ApiBearerAuth()
  @RequirePermissions(Permission.PAYMENT_CREATE)
  @ApiOperation({ summary: 'Initiate online payment order' })
  @ApiResponse({ status: 201, description: 'Order session payload.' })
  initiate(
    @Param('invoiceId') invoiceId: string,
    @CurrentUser() user: UserContext,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.paymentsService.initiateOnlinePayment(clinicId, invoiceId);
  }

  @Post('webhook')
  @Public()
  @HttpCode(200)
  @ApiOperation({ summary: 'Simulated payment gateway webhook callback' })
  @ApiResponse({
    status: 200,
    description: 'Webhook callback processed successfully.',
  })
  webhook(@Body() dto: VerifyPaymentDto) {
    return this.paymentsService.verifyWebhookPayment(dto);
  }

  @Get()
  @ApiBearerAuth()
  @RequirePermissions(Permission.PAYMENT_VIEW)
  @ApiOperation({ summary: 'List clinic payment transactions' })
  @ApiResponse({ status: 200, description: 'List of payments.' })
  findAll(
    @CurrentUser() user: UserContext,
    @Query('invoiceId') invoiceId?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.paymentsService.findAll(clinicId, invoiceId);
  }
}
