import { parseOptionChainCsv } from './csv-parser.js';

describe('parseOptionChainCsv', () => {
  it('parses valid CSV with BOM/CRLF, maps CE/PE to CALL/PUT, and sorts by strike', () => {
    const csv =
      '\uFEFFsymbol,expiry,strike,type,ltp,bid,ask,oi\r\n' +
      'NIFTY,2026-12-17,24200,CE,110,108,112,150000\r\n' +
      'NIFTY,2026-12-17,24000,PE,95.5,94,97,210000\r\n' +
      'NIFTY,2026-12-17,24000,CE,215,213,217,180000\r\n';

    const res = parseOptionChainCsv(csv);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.symbol).toBe('NIFTY');
      expect(res.data.expiry).toBe('2026-12-17');
      expect(res.data.rows).toEqual([
        {
          strike: 24000,
          type: 'CALL',
          ltp: 215,
          bid: 213,
          ask: 217,
          oi: 180000,
        },
        { strike: 24000, type: 'PUT', ltp: 95.5, bid: 94, ask: 97, oi: 210000 },
        {
          strike: 24200,
          type: 'CALL',
          ltp: 110,
          bid: 108,
          ask: 112,
          oi: 150000,
        },
      ]);
    }
  });

  it('rejects missing required header columns', () => {
    const csv =
      'symbol,expiry,strike,type,ltp,bid,ask\nNIFTY,2026-12-17,24000,CE,200,198,202\n';
    const res = parseOptionChainCsv(csv);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toEqual([
        { row: 1, field: 'oi', message: 'Missing required CSV column "oi".' },
      ]);
    }
  });

  it('reports exact 1-based row numbers and fields for bid>ask, negative prices, bad type, bad expiry, and duplicates', () => {
    const csv = [
      'symbol,expiry,strike,type,ltp,bid,ask,oi', // row 1
      'NIFTY,2026-12-17,24000,CE,200,205,202,1000', // row 2: bid > ask
      'NIFTY,2026-12-17,24100,XX,-5,10,12,1000', // row 3: bad type + negative ltp
      'NIFTY,2026-12-17,24000,CE,195,194,196,500', // row 4: duplicate 24000 CE
      'NIFTY,2026-02-30,24200,PE,50,49,51,10.5', // row 5: bad calendar expiry + fractional oi
    ].join('\n');

    const res = parseOptionChainCsv(csv);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ row: 2, field: 'bid' }),
          expect.objectContaining({ row: 3, field: 'type' }),
          expect.objectContaining({ row: 3, field: 'ltp' }),
          expect.objectContaining({ row: 4, field: 'strike' }),
          expect.objectContaining({ row: 5, field: 'expiry' }),
          expect.objectContaining({ row: 5, field: 'oi' }),
        ]),
      );
    }
  });
});
