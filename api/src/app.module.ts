import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    // Reads api/.env first, then the repo-root .env shared with Docker Compose.
    // Real environment variables (set by Compose in Docker) always win.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
