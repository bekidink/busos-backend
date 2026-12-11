/**
 * Hand-rolled CSV parser/writer - no dependency, same philosophy as finance's
 * ledger CSV export (services/finance/src/ledger/ledger-reports.service.ts).
 *
 * Assumptions (document these - a first-version import/export tool, not a full CSV spec):
 *  - UTF-8 text, comma-delimited, double-quote quoting (RFC 4180-style).
 *  - A field is quoted only when it contains a comma, double quote, or newline; a literal
 *    double quote inside a quoted field is escaped by doubling it (`""`), per RFC 4180.
 *  - Line endings `\r\n` or `\n` are both accepted; a quoted field MAY itself contain a
 *    newline (the parser is a proper character-by-character state machine, not a naive
 *    line-split, specifically so that case works).
 *  - The first row is always a header row; its cells become the object keys for every
 *    data row. A short row (fewer cells than the header) pads missing cells with ''; a
 *    long row's extra cells are ignored (neither is treated as a parse error - malformed
 *    width is reported as a per-row validation error upstream instead, e.g. "missing column").
 *  - Blank trailing lines (common when a CSV is saved with a final newline) are skipped.
 */

export interface ParsedCsv {
  header: string[];
  /** One plain object per data row, column name -> raw string value (CSV has no types). */
  rows: Record<string, string>[];
}

export function parseCsv(content: string): ParsedCsv {
  const table = parseRows(content);
  if (table.length === 0) return { header: [], rows: [] };
  const [header, ...dataRows] = table;
  const rows = dataRows
    .filter((cells) => !(cells.length === 1 && cells[0] === '')) // skip wholly-blank lines
    .map((cells) => {
      const row: Record<string, string> = {};
      header!.forEach((col, i) => {
        row[col] = cells[i] ?? '';
      });
      return row;
    });
  return { header: header!, rows };
}

/** Character-by-character RFC 4180 state machine: field/record boundaries, quotes, escapes. */
function parseRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = content.length;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < n) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      endField();
      i += 1;
      continue;
    }
    if (ch === '\r') {
      i += 1;
      continue; // swallow; \n (if present) ends the row below
    }
    if (ch === '\n') {
      endRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  // Final row (file may or may not end with a newline).
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/** The inverse of parseCsv's escaping rule, for export. */
function escapeCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Record<string, unknown>[]): string {
  const lines = [header.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(header.map((col) => escapeCell(row[col])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
