import { readFileSync } from 'node:fs';
import path from 'node:path';
import { analyseStrategy } from '../engine/index.js';
import { parseOptionChainCsv } from './csv-parser.js';

describe('Sample CSV files', () => {
  const samplesDir = path.resolve(import.meta.dirname, '../../../samples');

  it('parses samples/nifty_chain.csv and reproduces the README Bull Call Spread numbers', () => {
    const csv = readFileSync(path.join(samplesDir, 'nifty_chain.csv'), 'utf8');
    const parsed = parseOptionChainCsv(csv);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.symbol).toBe('NIFTY');
    expect(parsed.data.expiry).toBe('2026-12-31');
    expect(parsed.data.rows).toHaveLength(22);

    const ce24000 = parsed.data.rows.find(
      (r) => r.strike === 24000 && r.type === 'CALL',
    );
    const ce24200 = parsed.data.rows.find(
      (r) => r.strike === 24200 && r.type === 'CALL',
    );
    expect(ce24000?.ltp).toBe(200);
    expect(ce24200?.ltp).toBe(100);

    const analysis = analyseStrategy({
      spot: 24000,
      expiryDate: parsed.data.expiry,
      snapshotTime: '2026-12-03T11:30:00+05:30',
      legs: [
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 24000,
          premium: ce24000!.ltp,
          lots: 1,
          lotSize: 75,
        },
        {
          side: 'SELL',
          optionType: 'CALL',
          strike: 24200,
          premium: ce24200!.ltp,
          lots: 1,
          lotSize: 75,
        },
      ],
    });

    expect(analysis.maxProfit).toBe(7500);
    expect(analysis.maxLoss).toBe(-7500);
    expect(analysis.breakevens).toEqual([24100]);
    expect(analysis.hasMissingIv).toBe(false);

    // Edge row: 23500 CE @ 450 is below intrinsic (~500) -> flagged without crashing
    const ce23500 = parsed.data.rows.find(
      (r) => r.strike === 23500 && r.type === 'CALL',
    );
    const edgeAnalysis = analyseStrategy({
      spot: 24000,
      expiryDate: parsed.data.expiry,
      snapshotTime: '2026-12-03T11:30:00+05:30',
      legs: [
        {
          side: 'BUY',
          optionType: 'CALL',
          strike: 23500,
          premium: ce23500!.ltp,
          lots: 1,
          lotSize: 75,
        },
      ],
    });
    expect(edgeAnalysis.hasMissingIv).toBe(true);
    expect(edgeAnalysis.legs[0].ivStatus).toBe('BELOW_INTRINSIC');
  });

  it('rejects samples/bad_chain.csv with row-level errors for every bad row', () => {
    const csv = readFileSync(path.join(samplesDir, 'bad_chain.csv'), 'utf8');
    const parsed = parseOptionChainCsv(csv);

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;

    expect(parsed.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 2, field: 'bid' }),
        expect.objectContaining({ row: 3, field: 'ltp' }),
        expect.objectContaining({ row: 4, field: 'type' }),
        expect.objectContaining({ row: 5, field: 'strike' }),
      ]),
    );
  });
});
