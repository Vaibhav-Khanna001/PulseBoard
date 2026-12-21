import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CheckResult } from './check-result.entity.js';
import { CheckerService } from './checker.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CheckResult])],
  providers: [CheckerService],
  exports: [TypeOrmModule, CheckerService],
})
export class ChecksModule {}
