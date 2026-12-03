import { jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import { analyseStrategy } from '../engine/index.js';
import { LlmExplainService } from './llm.explain.service.js';
import { MockExplainService } from './mock.explain.service.js';
import { buildExplainUserPrompt, EXPLAIN_SYSTEM_PROMPT } from './prompt.js';

describe('ExplainService (Mock & LLM)', () => {
  const mockService = new MockExplainService();

  it('explains a Short Straddle accurately: sold-leg mechanics, Unlimited loss, positive theta, negative vega, no advice', async () => {
    const analysis = analyseStrategy({
      spot: 24000,
      expiryDate: '2026-12-17',
      snapshotTime: '2026-12-10T10:00:00Z',
      legs: [
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24000,
          premium: 150,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'PUT',
          strike: 24000,
          premium: 120,
          lots: 1,
          lotSize: 75,
        },
      ],
    });

    const text = await mockService.explain({
      symbol: 'NIFTY',
      expiry: '2026-12-17',
      spot: analysis.spot,
      legs: analysis.legs,
      netGreeks: analysis.netGreeks,
      maxProfit: analysis.maxProfit,
      maxLoss: analysis.maxLoss,
      breakevens: analysis.breakevens,
    });

    expect(text).toContain('SELL 1x 24000 CE');
    expect(text).toContain('collected'.slice(0, 7)); // "collect premium upfront"
    expect(text).toContain('Unlimited');
    expect(text).toContain('23730.00');
    expect(text).toContain('24270.00');
    expect(text).toContain('Time passing works in your favor');
    expect(text).toContain('Lower volatility helps');
    expect(text).toContain('not investment advice');
  });

  it('falls back to MockExplainService when LLM_API_KEY is missing', async () => {
    const configMock = {
      get: jest.fn((key: string) => (key === 'LLM_API_KEY' ? '' : undefined)),
    } as unknown as ConfigService;

    const llmService = new LlmExplainService(configMock, mockService);
    const analysis = analyseStrategy({
      spot: 24050,
      expiryDate: '2026-12-17',
      snapshotTime: '2026-12-10T10:00:00Z',
      legs: [
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24000,
          premium: 200,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24200,
          premium: 100,
          lots: 1,
          lotSize: 75,
        },
      ],
    });

    const text = await llmService.explain({
      symbol: 'NIFTY',
      spot: analysis.spot,
      legs: analysis.legs,
      netGreeks: analysis.netGreeks,
      maxProfit: analysis.maxProfit,
      maxLoss: analysis.maxLoss,
      breakevens: analysis.breakevens,
    });

    expect(text).toContain('₹7500');
    expect(text).toContain('24100.00');
    expect(text).toContain('not investment advice');
  });

  it('keeps prompt rules explicit about numbers, sold legs, and no investment advice', () => {
    expect(EXPLAIN_SYSTEM_PROMPT).toContain('ONLY use numbers');
    expect(EXPLAIN_SYSTEM_PROMPT).toContain('SELL leg');
    expect(EXPLAIN_SYSTEM_PROMPT).toContain('NEVER give investment advice');

    const prompt = buildExplainUserPrompt({
      symbol: 'NIFTY',
      spot: 24000,
      legs: [],
      netGreeks: { delta: 0, gamma: 0, theta: 120, vega: -50 },
      maxProfit: 7500,
      maxLoss: -7500,
      breakevens: [24100],
    });
    expect(prompt).toContain('"maxProfit": 7500');
  });
});
