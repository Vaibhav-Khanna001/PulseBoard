import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CreateMaintenanceDto } from './dto/create-maintenance.dto.js';
import { MaintenanceWindow } from './maintenance-window.entity.js';
import { MaintenanceService } from './maintenance.service.js';

@ApiTags('maintenance')
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  /** Upcoming and in-progress windows, plus those that ended in the last 7 days. */
  @Get()
  @ApiOkResponse({ type: [MaintenanceWindow] })
  list(): Promise<MaintenanceWindow[]> {
    return this.maintenance.list();
  }

  /** Schedules a window (admin). One that has already started takes effect at once. */
  @Post()
  @ApiCreatedResponse({ type: MaintenanceWindow })
  create(@Body() dto: CreateMaintenanceDto): Promise<MaintenanceWindow> {
    return this.maintenance.create(dto);
  }

  /** Cancels a window, or ends one in progress now (admin). */
  @Delete(':id')
  @HttpCode(204)
  @ApiNotFoundResponse({ description: 'Maintenance window not found' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.maintenance.remove(id);
  }
}
