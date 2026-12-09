// `npm run parts`: copy design/data/parts.csv into src/vessel/partTable.ts, so the game (and Node,
// for tests and a later server) can read the parts without reading files. The CSV is the source;
// never edit partTable.ts by hand. A test (src/vessel/parts.test.ts) fails if the two differ.

import { readFileSync, writeFileSync } from 'node:fs';

/** Split CSV text into rows of fields (handles quoted fields with commas). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

/** The TypeScript source for the table. */
export function partTableSource(csvText) {
  const [header, ...rows] = parseCsv(csvText);
  const objects = rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
  return (
    '// Generated from design/data/parts.csv by `npm run parts`. Do not edit by hand.\n' +
    '// Each row is the CSV row as text; src/vessel/parts.ts turns it into numbers.\n\n' +
    `export const PART_ROWS: readonly Readonly<Record<string, string>>[] = ${JSON.stringify(objects, null, 2)};\n`
  );
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('parts-table.mjs')) {
  const src = partTableSource(readFileSync('design/data/parts.csv', 'utf8'));
  writeFileSync('src/vessel/partTable.ts', src);
  console.log('wrote src/vessel/partTable.ts');
}
