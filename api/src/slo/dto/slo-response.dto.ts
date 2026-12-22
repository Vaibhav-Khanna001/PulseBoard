import { ApiProperty } from '@nestjs/swagger';
import { BURN_WINDOWS, SLO_ALERT_LEVELS } from '../slo.js';
import type { BurnWindow, SloAlertLevel } from '../slo.js';

export class BurnWindowDto {
  @ApiProperty({ enum: BURN_WINDOWS })
  window: BurnWindow;

  @ApiProperty({ type: 'integer' })
  totalChecks: number;

  @ApiProperty({ type: 'integer' })
  failedChecks: number;

  /** Error rate divided by the error budget's rate; 1 spends the budget in exactly 30 days. */
  @ApiProperty({ type: 'number', nullable: true })
  burnRate: number | null;
}

export class SloDto {
  /** Availability objective in percent. */
  target: number;

  @ApiProperty({ type: 'integer' })
  windowDays: number;

  @ApiProperty({ type: 'integer' })
  totalChecks: number;

  @ApiProperty({ type: 'integer' })
  failedChecks: number;

  @ApiProperty({ type: 'number', nullable: true })
  uptimePct: number | null;

  /** Failed checks the target allows over the window. */
  allowedFailures: number;

  /** Share of the error budget left; negative once the SLO is missed. */
  budgetRemainingPct: number;

  @ApiProperty({ type: [BurnWindowDto] })
  windows: BurnWindowDto[];

  /** The alert level the burn rates call for right now. */
  @ApiProperty({ enum: SLO_ALERT_LEVELS })
  alertLevel: SloAlertLevel;
}
