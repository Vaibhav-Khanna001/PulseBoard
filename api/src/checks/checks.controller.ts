import { Controller, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNotFoundResponse, ApiTags } from '@nestjs/swagger';
import { CheckResult } from './check-result.entity.js';
import { CheckRunnerService } from './check-runner.service.js';

// Lives here rather than in MonitorsController so that the checks module depends
// on the monitors module and never the other way round (no circular import).
@ApiTags('checks')
@Controller('monitors/:id/check')
export class ChecksController {
  constructor(private readonly runner: CheckRunnerService) {}

  /** Runs a check immediately, outside the schedule, and returns the result. */
  @Post()
  @ApiCreatedResponse({ type: CheckResult })
  @ApiNotFoundResponse({ description: 'Monitor not found' })
  async checkNow(@Param('id', ParseUUIDPipe) id: string): Promise<CheckResult> {
    const check = await this.runner.runAndRecord(id);
    if (!check) throw new NotFoundException('Monitor not found');
    return check;
  }
}
