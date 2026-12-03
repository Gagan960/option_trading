import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AnalysisModule } from '../analysis/analysis.module.js';
import { ExplainController } from './explain.controller.js';
import { EXPLAIN_SERVICE } from './explain.interface.js';
import { LlmExplainService } from './llm.explain.service.js';
import { MockExplainService } from './mock.explain.service.js';

@Module({
  imports: [ConfigModule, AnalysisModule],
  controllers: [ExplainController],
  providers: [
    MockExplainService,
    LlmExplainService,
    {
      provide: EXPLAIN_SERVICE,
      inject: [ConfigService, MockExplainService, LlmExplainService],
      useFactory: (
        config: ConfigService,
        mockService: MockExplainService,
        llmService: LlmExplainService,
      ) => {
        const provider = (
          config.get<string>('EXPLAIN_PROVIDER') ?? 'mock'
        ).toLowerCase();
        const hasKey = Boolean(config.get<string>('LLM_API_KEY')?.trim());
        return provider === 'llm' && hasKey ? llmService : mockService;
      },
    },
  ],
})
export class ExplainModule {}
