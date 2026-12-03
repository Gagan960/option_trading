import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

import { AnalysisModule } from './analysis/analysis.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { ChainsModule } from './chains/chains.module.js';
import { ExplainModule } from './explain/explain.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { StrategiesModule } from './strategies/strategies.module.js';

@Module({
  imports: [
    // Load environment variables from .env
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    // Global authentication guard (@Public() opens specific routes)
    AuthenticationModule.forRoot({}),

    PrismaModule,

    // MongoDB connection
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGO_URI'),
      }),
    }),

    AuthModule,
    ChainsModule,
    StrategiesModule,
    AnalysisModule,
    ExplainModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
