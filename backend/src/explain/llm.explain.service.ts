import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ExplainInput, ExplainService } from './explain.interface.js';
import { MockExplainService } from './mock.explain.service.js';
import { buildExplainUserPrompt, EXPLAIN_SYSTEM_PROMPT } from './prompt.js';

interface OpenAiChatResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

@Injectable()
export class LlmExplainService implements ExplainService {
  readonly providerName = 'llm' as const;
  private readonly logger = new Logger(LlmExplainService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly mockFallback: MockExplainService,
  ) {}

  async explain(input: ExplainInput): Promise<string> {
    const apiKey = this.configService.get<string>('LLM_API_KEY')?.trim();
    if (!apiKey) {
      this.logger.warn(
        'LLM_API_KEY is missing; falling back to MockExplainService.',
      );
      return this.mockFallback.explain(input);
    }

    const baseUrl = (
      this.configService.get<string>('LLM_API_BASE_URL') ??
      'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    const model = this.configService.get<string>('LLM_MODEL') ?? 'gpt-4o-mini';

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: EXPLAIN_SYSTEM_PROMPT },
            { role: 'user', content: buildExplainUserPrompt(input) },
          ],
        }),
      });

      if (!response.ok) {
        this.logger.warn(
          `LLM API returned ${response.status}; falling back to MockExplainService.`,
        );
        return this.mockFallback.explain(input);
      }

      const data = (await response.json()) as OpenAiChatResponse;
      const content = data.choices?.[0]?.message?.content?.trim();
      if (!content) {
        this.logger.warn(
          'LLM API returned empty content; falling back to MockExplainService.',
        );
        return this.mockFallback.explain(input);
      }

      return content;
    } catch (error) {
      this.logger.warn(
        `LLM request failed (${error instanceof Error ? error.message : String(error)}); falling back to MockExplainService.`,
      );
      return this.mockFallback.explain(input);
    }
  }
}
