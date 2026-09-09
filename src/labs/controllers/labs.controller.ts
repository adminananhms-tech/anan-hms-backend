import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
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
import { LabsService } from '../services/labs.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  CreateLabTestDto,
  CreateLabOrderDto,
  UpdateLabOrderDto,
} from '@clinic-management/validation';

@ApiTags('Laboratory')
@ApiBearerAuth()
@Controller('labs')
export class LabsController {
  constructor(private labsService: LabsService) {}

  // Catalog configuration endpoints
  @Post('tests')
  @RequirePermissions(Permission.LAB_CREATE)
  @ApiOperation({ summary: 'Add lab test definition to clinic catalog' })
  @ApiResponse({ status: 201, description: 'Test catalog item created.' })
  createCatalogItem(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateLabTestDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.labsService.createTestCatalogItem(clinicId, dto);
  }

  @Get('tests')
  @RequirePermissions(Permission.LAB_VIEW)
  @ApiOperation({ summary: 'List clinic lab catalog tests' })
  @ApiResponse({ status: 200, description: 'List of configured tests.' })
  findAllCatalogItems(@CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.labsService.findAllCatalogItems(clinicId);
  }

  @Delete('tests/:id')
  @RequirePermissions(Permission.LAB_UPDATE)
  @ApiOperation({ summary: 'Delete lab test definition from catalog' })
  @ApiResponse({ status: 200, description: 'Catalog item removed.' })
  deleteCatalogItem(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.labsService.deleteTestCatalogItem(id, clinicId);
  }

  // Lab Orders Queue endpoints
  @Post('orders')
  @RequirePermissions(Permission.LAB_CREATE)
  @ApiOperation({ summary: 'Manually order a lab test' })
  @ApiResponse({ status: 201, description: 'Lab order created successfully.' })
  createOrder(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateLabOrderDto,
  ) {
    const clinicId = user.clinicId;
    const doctorId = user.id;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.labsService.createOrder(clinicId, doctorId, dto);
  }

  @Get('orders')
  @RequirePermissions(Permission.LAB_VIEW)
  @ApiOperation({ summary: 'List and filter pending/completed lab queue orders' })
  @ApiResponse({ status: 200, description: 'Filtered lab queue list.' })
  findAllOrders(
    @CurrentUser() user: UserContext,
    @Query('patientId') patientId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.labsService.findAllOrders(clinicId, {
      patientId,
      status,
      search,
    });
  }

  @Get('orders/:id')
  @RequirePermissions(Permission.LAB_VIEW)
  @ApiOperation({ summary: 'Get details of single lab order' })
  @ApiResponse({ status: 200, description: 'Detailed lab order record.' })
  findOneOrder(@Param('id') id: string, @CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.labsService.findOneOrder(id, clinicId);
  }

  @Patch('orders/:id')
  @RequirePermissions(Permission.LAB_UPDATE)
  @ApiOperation({ summary: 'Update status / log results / upload PDF report' })
  @ApiResponse({ status: 200, description: 'Lab order successfully updated.' })
  updateOrder(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateLabOrderDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new Error('Clinic context is required.');
    }
    return this.labsService.updateOrder(id, clinicId, dto);
  }
}
