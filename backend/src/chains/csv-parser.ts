import { OptionType, parseExpiryIst } from '../engine/index.js';

export interface CsvRowError {
  row: number;
  field: string;
  message: string;
}

export interface ParsedChainRow {
  strike: number;
  type: OptionType;
  ltp: number;
  bid: number;
  ask: number;
  oi: number;
}

export interface ParsedChainCsv {
  symbol: string;
  expiry: string;
  rows: ParsedChainRow[];
}

export type CsvParseResult =
  { ok: true; data: ParsedChainCsv } | { ok: false; errors: CsvRowError[] };

const REQUIRED_HEADERS = [
  'symbol',
  'expiry',
  'strike',
  'type',
  'ltp',
  'bid',
  'ask',
  'oi',
] as const;

const CSV_TYPE_TO_OPTION_TYPE: Record<string, OptionType> = {
  CE: 'CALL',
  PE: 'PUT',
};

/** Splits a single CSV line while honoring RFC-4180 double-quoted fields. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseFiniteNumber(raw: string): number | null {
  if (!raw) {
    return null;
  }
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parses and validates an option chain CSV buffer.
 * Required columns: symbol,expiry,strike,type,ltp,bid,ask,oi.
 * Collects all row-level errors (1-based CSV line numbers) rather than failing on the first error.
 */
export function parseOptionChainCsv(csvText: string): CsvParseResult {
  // Strip UTF-8 BOM if present and normalize CRLF -> LF
  const normalized = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');

  // Keep original 1-based line numbers while skipping empty lines
  const nonEmptyLines: Array<{ lineNumber: number; content: string }> = [];
  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (trimmed.length > 0) {
      nonEmptyLines.push({ lineNumber: i + 1, content: trimmed });
    }
  }

  if (nonEmptyLines.length < 2) {
    return {
      ok: false,
      errors: [
        {
          row: 1,
          field: 'file',
          message: 'CSV must include a header row and at least one data row.',
        },
      ],
    };
  }

  const headerCells = splitCsvLine(nonEmptyLines[0].content).map((h) =>
    h.toLowerCase(),
  );
  const headerIndex = new Map<string, number>();
  headerCells.forEach((h, idx) => {
    if (!headerIndex.has(h)) {
      headerIndex.set(h, idx);
    }
  });

  const missingHeaders = REQUIRED_HEADERS.filter(
    (col) => !headerIndex.has(col),
  );
  if (missingHeaders.length > 0) {
    return {
      ok: false,
      errors: missingHeaders.map((field) => ({
        row: nonEmptyLines[0].lineNumber,
        field,
        message: `Missing required CSV column "${field}".`,
      })),
    };
  }

  const errors: CsvRowError[] = [];
  const rows: ParsedChainRow[] = [];
  const seenStrikeType = new Set<string>();
  let chainSymbol: string | null = null;
  let chainExpiry: string | null = null;

  for (let i = 1; i < nonEmptyLines.length; i++) {
    const { lineNumber, content } = nonEmptyLines[i];
    const cells = splitCsvLine(content);

    const getCell = (col: (typeof REQUIRED_HEADERS)[number]): string => {
      const idx = headerIndex.get(col) ?? -1;
      return idx >= 0 && idx < cells.length ? cells[idx] : '';
    };

    const symbol = getCell('symbol').toUpperCase();
    const expiry = getCell('expiry');
    const rawStrike = getCell('strike');
    const rawType = getCell('type').toUpperCase();
    const rawLtp = getCell('ltp');
    const rawBid = getCell('bid');
    const rawAsk = getCell('ask');
    const rawOi = getCell('oi');

    let rowValid = true;

    if (!symbol) {
      errors.push({
        row: lineNumber,
        field: 'symbol',
        message: 'symbol is required.',
      });
      rowValid = false;
    } else if (chainSymbol === null) {
      chainSymbol = symbol;
    } else if (symbol !== chainSymbol) {
      errors.push({
        row: lineNumber,
        field: 'symbol',
        message: `symbol "${symbol}" does not match chain symbol "${chainSymbol}".`,
      });
      rowValid = false;
    }

    if (!expiry) {
      errors.push({
        row: lineNumber,
        field: 'expiry',
        message: 'expiry is required (YYYY-MM-DD).',
      });
      rowValid = false;
    } else {
      try {
        parseExpiryIst(expiry);
        if (chainExpiry === null) {
          chainExpiry = expiry;
        } else if (expiry !== chainExpiry) {
          errors.push({
            row: lineNumber,
            field: 'expiry',
            message: `expiry "${expiry}" does not match chain expiry "${chainExpiry}".`,
          });
          rowValid = false;
        }
      } catch (err) {
        errors.push({
          row: lineNumber,
          field: 'expiry',
          message:
            err instanceof Error ? err.message : 'Invalid expiry date format.',
        });
        rowValid = false;
      }
    }

    const strike = parseFiniteNumber(rawStrike);
    if (strike === null || strike <= 0) {
      errors.push({
        row: lineNumber,
        field: 'strike',
        message: 'strike must be a positive number.',
      });
      rowValid = false;
    }

    const mappedType = CSV_TYPE_TO_OPTION_TYPE[rawType];
    if (!mappedType) {
      errors.push({
        row: lineNumber,
        field: 'type',
        message: 'type must be "CE" or "PE".',
      });
      rowValid = false;
    }

    const ltp = parseFiniteNumber(rawLtp);
    if (ltp === null || ltp < 0) {
      errors.push({
        row: lineNumber,
        field: 'ltp',
        message: 'ltp must be a non-negative number.',
      });
      rowValid = false;
    }

    const bid = parseFiniteNumber(rawBid);
    if (bid === null || bid < 0) {
      errors.push({
        row: lineNumber,
        field: 'bid',
        message: 'bid must be a non-negative number.',
      });
      rowValid = false;
    }

    const ask = parseFiniteNumber(rawAsk);
    if (ask === null || ask < 0) {
      errors.push({
        row: lineNumber,
        field: 'ask',
        message: 'ask must be a non-negative number.',
      });
      rowValid = false;
    }

    if (bid !== null && ask !== null && bid > ask) {
      errors.push({
        row: lineNumber,
        field: 'bid',
        message: `bid (${bid}) cannot be greater than ask (${ask}).`,
      });
      rowValid = false;
    }

    const oi = parseFiniteNumber(rawOi);
    if (oi === null || oi < 0 || !Number.isInteger(oi)) {
      errors.push({
        row: lineNumber,
        field: 'oi',
        message: 'oi must be a non-negative integer.',
      });
      rowValid = false;
    }

    if (strike !== null && mappedType) {
      const key = `${strike}:${mappedType}`;
      if (seenStrikeType.has(key)) {
        errors.push({
          row: lineNumber,
          field: 'strike',
          message: `Duplicate strike ${strike} and type ${rawType}.`,
        });
        rowValid = false;
      } else {
        seenStrikeType.add(key);
      }
    }

    if (
      rowValid &&
      strike !== null &&
      mappedType &&
      ltp !== null &&
      bid !== null &&
      ask !== null &&
      oi !== null
    ) {
      rows.push({
        strike,
        type: mappedType,
        ltp,
        bid,
        ask,
        oi,
      });
    }
  }

  if (errors.length > 0 || !chainSymbol || !chainExpiry) {
    return { ok: false, errors };
  }

  rows.sort((a, b) =>
    a.strike !== b.strike ? a.strike - b.strike : a.type.localeCompare(b.type),
  );

  return {
    ok: true,
    data: {
      symbol: chainSymbol,
      expiry: chainExpiry,
      rows,
    },
  };
}
