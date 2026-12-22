import { unzipSync } from 'fflate';
import type { Expense } from '../types';

export type FideuramCell = string | number | boolean | Date | null;

export interface FideuramRow {
  row: number;
  date: string;
  amount: number; // positivo = entrata, negativo = uscita
  currency: string;
  operation: string;
  details: string;
  account: string;
  status: string;
  bankCategory: string;
  mappedCategoryKey: string;
  mappedCategoryLabel: string;
  importKey: string;
  isDuplicate: boolean;
  error: string;
}

const HEADERS = [
  'Data',
  'Operazione',
  'Dettagli',
  'Conto o carta',
  'Contabilizzazione',
  'Categoria',
  'Valuta',
  'Importo',
];

const CATEGORY_LABELS: Record<string, string> = {
  spesa: 'Spesa',
  ristoranti: 'Ristoranti e bar',
  casa: 'Casa',
  trasporti: 'Auto e trasporti',
  viaggi: 'Viaggi',
  svago: 'Svago',
  shopping: 'Shopping',
  salute: 'Salute',
  regali: 'Regali',
  animali: 'Animali',
  altro: 'Altro',
  da_categorizzare: 'Da categorizzare',
  stipendi: 'Stipendi',
  rendite: 'Interessi, dividendi e affitti ricevuti',
  trasferimenti: 'Trasferimenti',
};

const norm = (value: FideuramCell | undefined): string =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const normKey = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('it')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function mapFideuramCategoryToBauSplit(
  bankCategory: string,
  operation: string,
  details: string
): { key: string; label: string } {
  const candidates = [bankCategory, `${operation} ${details}`];
  for (const raw of candidates) {
    const k = normKey(raw);
    if (!k) continue;

    if (
      k.includes('trasferiment') ||
      k.includes('girocont') ||
      k.includes('ricarica carta') ||
      k.includes('passaggio tra')
    ) {
      return { key: 'trasferimenti', label: CATEGORY_LABELS.trasferimenti };
    }
    if (k.includes('stipend') || k.includes('pension') || k.includes('emolument')) {
      return { key: 'stipendi', label: CATEGORY_LABELS.stipendi };
    }
    if (
      k.includes('interess') ||
      k.includes('dividend') ||
      k.includes('cedol') ||
      k.includes('affitti ricevuti') ||
      k.includes('affitti percepiti')
    ) {
      return { key: 'rendite', label: CATEGORY_LABELS.rendite };
    }
    if (
      k.includes('alimentari') ||
      k.includes('supermercat') ||
      k.includes('spesa') ||
      k.includes('esselunga') ||
      k.includes('coop') ||
      k.includes('lidl') ||
      k.includes('conad') ||
      k.includes('carrefour') ||
      k.includes('eurospin')
    ) {
      return { key: 'spesa', label: CATEGORY_LABELS.spesa };
    }
    if (
      k.includes('ristorant') ||
      k.includes('bar') ||
      k.includes('pizzer') ||
      k.includes('caffe') ||
      k.includes('deliveroo') ||
      k.includes('glovo') ||
      k.includes('just eat') ||
      k.includes('fast food')
    ) {
      return { key: 'ristoranti', label: CATEGORY_LABELS.ristoranti };
    }
    if (
      k.includes('casa') ||
      k.includes('affitt') ||
      k.includes('mutu') ||
      k.includes('bollett') ||
      k.includes('abbonament') ||
      k.includes('utenze') ||
      k.includes('energia elettrica') ||
      k.includes('fornitura gas') ||
      k.includes('condomini') ||
      k.includes('cellulare') ||
      k.includes('internet') ||
      k.includes('manutenzione casa')
    ) {
      return { key: 'casa', label: CATEGORY_LABELS.casa };
    }
    if (
      k.includes('trasport') ||
      k.includes('auto') ||
      k.includes('carburant') ||
      k.includes('benzina') ||
      k.includes('diesel') ||
      k.includes('pedagg') ||
      k.includes('telepass') ||
      k.includes('treno') ||
      k.includes('aereo') ||
      k.includes('nave') ||
      k.includes('taxi') ||
      k.includes('parchegg') ||
      k.includes('nolegg')
    ) {
      return { key: 'trasporti', label: CATEGORY_LABELS.trasporti };
    }
    if (k.includes('viagg') || k.includes('vacanz') || k.includes('hotel') || k.includes('booking') || k.includes('airbnb')) {
      return { key: 'viaggi', label: CATEGORY_LABELS.viaggi };
    }
    if (
      k.includes('svago') ||
      k.includes('tempo libero') ||
      k.includes('sport') ||
      k.includes('palestr') ||
      k.includes('spettacol') ||
      k.includes('muse') ||
      k.includes('cinema') ||
      k.includes('concert') ||
      k.includes('associazion') ||
      k.includes('divertiment') ||
      k.includes('locali') ||
      k.includes('hobby')
    ) {
      return { key: 'svago', label: CATEGORY_LABELS.svago };
    }
    if (
      k.includes('shopping') ||
      k.includes('abbigliament') ||
      k.includes('accessori') ||
      k.includes('amazon') ||
      k.includes('hi tech') ||
      k.includes('informatica') ||
      k.includes('elettronica')
    ) {
      return { key: 'shopping', label: CATEGORY_LABELS.shopping };
    }
    if (
      k.includes('salut') ||
      k.includes('farmac') ||
      k.includes('medic') ||
      k.includes('clinich') ||
      k.includes('dentist') ||
      k.includes('ospedal') ||
      k.includes('cura personale')
    ) {
      return { key: 'salute', label: CATEGORY_LABELS.salute };
    }
    if (k.includes('regal') || k.includes('donazion')) {
      return { key: 'regali', label: CATEGORY_LABELS.regali };
    }
    if (k.includes('animal') || k.includes('veterinar') || k.includes('arcaplanet')) {
      return { key: 'animali', label: CATEGORY_LABELS.animali };
    }
    if (
      k.includes('altre entrate') ||
      k.includes('altre uscite') ||
      k.includes('altro') ||
      k.includes('tasse') ||
      k.includes('impost') ||
      k.includes('commission') ||
      k.includes('bolli') ||
      k.includes('assicurazion') ||
      k.includes('preliev') ||
      k.includes('servizi')
    ) {
      return { key: 'altro', label: CATEGORY_LABELS.altro };
    }
  }

  return { key: 'da_categorizzare', label: CATEGORY_LABELS.da_categorizzare };
}

function parseDateValue(value: FideuramCell | undefined): string {
  let date =
    value instanceof Date
      ? value.toISOString().slice(0, 10)
      : String(value ?? '').trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(date)) {
    const [d, m, y] = date.split('/');
    date = `${y}-${m}-${d}`;
  }
  const today = new Date().toISOString().slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    date > today
  ) {
    throw new Error('Data non valida o futura');
  }
  return date;
}

function parseAmountValue(raw: FideuramCell | undefined): number {
  if (raw === null || raw === undefined || typeof raw === 'boolean' || raw instanceof Date) {
    throw new Error('Importo mancante o non valido');
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw === 0) throw new Error('Importo zero o non valido');
    return Math.round(raw * 100) / 100;
  }
  const str = String(raw).trim();
  if (!str) throw new Error('Importo mancante');
  // Gestisce sia formato italiano (1.234,56) che internazionale (1234.56)
  let cleaned = str.replace(/\s+/g, '');
  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num === 0) throw new Error('Importo non valido o zero');
  return Math.round(num * 100) / 100;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 16);
  }
  // Fallback deterministico se crypto.subtle non è disponibile
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(16).padStart(16, '0');
}

export const FIDEURAM_MARKER_PREFIX = '[Fideuram ID:';

export function extractFideuramImportKeys(expenses: Pick<Expense, 'note'>[]): Set<string> {
  const keys = new Set<string>();
  const re = /\[Fideuram ID:([a-f0-9]+)\]/i;
  for (const exp of expenses) {
    if (!exp.note) continue;
    const match = exp.note.match(re);
    if (match?.[1]) keys.add(match[1].toLowerCase());
  }
  return keys;
}

export async function parseFideuramSheets(
  sheets: { sheet: string; data: FideuramCell[][] }[],
  existingExpenses: Pick<Expense, 'note'>[] = []
): Promise<FideuramRow[]> {
  const candidates = sheets.flatMap((s) => {
    const headerIndex = s.data
      .slice(0, 60)
      .findIndex((row) => HEADERS.every((h) => row.some((c) => norm(c) === norm(h))));
    return headerIndex < 0 ? [] : [{ ...s, headerIndex }];
  });

  if (candidates.length !== 1) {
    throw new Error(
      candidates.length
        ? 'Più fogli con movimenti: esporta un solo elenco per file.'
        : 'Formato Fideuram non riconosciuto: mancano le colonne della lista operazioni.'
    );
  }

  const { data, headerIndex } = candidates[0];
  const columns = HEADERS.map((h) => {
    const matches = data[headerIndex].flatMap((c, i) => (norm(c) === norm(h) ? [i] : []));
    if (matches.length !== 1) throw new Error('Intestazione duplicata nel file.');
    return matches[0];
  });

  if (data.length - headerIndex - 1 > 10000) {
    throw new Error('Troppi movimenti: massimo 10.000 righe per file.');
  }

  const existingKeys = extractFideuramImportKeys(existingExpenses);
  const occurrences = new Map<string, number>();
  const rows: FideuramRow[] = [];

  for (let i = 0; i < data.length - headerIndex - 1; i++) {
    const cells = data[headerIndex + 1 + i];
    if (!cells || cells.every((c) => c === null || String(c).trim() === '')) continue;
    const values = columns.map((c) => cells[c]);
    const text = (idx: number) => String(values[idx] ?? '').trim();

    const operation = text(1);
    const details = text(2);
    const account = text(3);
    const status = text(4);
    const bankCategory = text(5);
    const currency = text(6).toUpperCase() || 'EUR';

    const rowResult: FideuramRow = {
      row: headerIndex + i + 2,
      date: '',
      amount: 0,
      currency,
      operation,
      details,
      account,
      status,
      bankCategory,
      mappedCategoryKey: 'da_categorizzare',
      mappedCategoryLabel: CATEGORY_LABELS.da_categorizzare,
      importKey: '',
      isDuplicate: false,
      error: '',
    };

    try {
      rowResult.date = parseDateValue(values[0]);
      if (!operation || !account) throw new Error('Operazione o conto/carta mancanti');
      if (norm(status) !== 'contabilizzato') {
        throw new Error('Non contabilizzato: saltato');
      }
      rowResult.amount = parseAmountValue(values[7]);

      const mapped = mapFideuramCategoryToBauSplit(bankCategory, operation, details);
      rowResult.mappedCategoryKey = mapped.key;
      rowResult.mappedCategoryLabel = mapped.label;

      const baseKey = JSON.stringify([
        norm(account),
        rowResult.date,
        rowResult.amount.toFixed(2),
        currency,
        norm(operation),
        norm(details),
      ]);
      const occ = occurrences.get(baseKey) ?? 0;
      occurrences.set(baseKey, occ + 1);

      rowResult.importKey = await sha256Hex(`fideuram-v1|${baseKey}|${occ}`);
      rowResult.isDuplicate = existingKeys.has(rowResult.importKey);
    } catch (err) {
      rowResult.error = err instanceof Error ? err.message : 'Riga non valida';
    }

    rows.push(rowResult);
  }

  return rows;
}

export async function readFideuramExcelFile(
  file: File,
  existingExpenses: Pick<Expense, 'note'>[] = []
): Promise<FideuramRow[]> {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > 2_000_000) {
    throw new Error('Il limite è 2 MB per file.');
  }
  let expanded = 0;
  let count = 0;
  try {
    unzipSync(new Uint8Array(bytes), {
      filter: (entry) => {
        expanded += entry.originalSize;
        count++;
        if (expanded > 12_000_000 || count > 200) {
          throw new Error('Archivio Excel troppo grande una volta aperto.');
        }
        return false;
      },
    });
  } catch {
    throw new Error('Excel non valido o troppo grande: usa un file .xlsx non protetto.');
  }

  const { default: readExcel } = await import('read-excel-file/browser');
  const sheets = await readExcel(bytes, { parseNumber: (v: string) => v });
  return parseFideuramSheets(sheets, existingExpenses);
}

export function buildFideuramExpenseNotes(row: FideuramRow): string {
  const parts: string[] = [];
  if (row.amount > 0) parts.push('[Entrata]');
  if (row.details) parts.push(row.details);
  if (row.account) parts.push(`Conto: ${row.account}`);
  if (row.bankCategory) parts.push(`Cat. Fideuram: ${row.bankCategory}`);
  parts.push(`${FIDEURAM_MARKER_PREFIX}${row.importKey}]`);
  return parts.join(' · ').slice(0, 1000);
}
