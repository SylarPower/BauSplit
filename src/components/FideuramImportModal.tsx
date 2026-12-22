import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { formatMoney } from '../lib/currencies';
import {
  buildFideuramExpenseNotes,
  readFideuramExcelFile,
  type FideuramRow,
} from '../lib/fideuramImport';
import {
  matchFideuramRowWithShares,
  type PersonalShareItem,
  type SharedMatchResult,
} from '../lib/personalGroup';
import type { Expense, ExpenseInput } from '../types';
import { Modal } from './Modal';

interface FideuramImportModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  existingExpenses: Expense[];
  personalShares?: PersonalShareItem[];
  currentUserId: string;
  baseCurrency: string;
  onImportExpense: (input: ExpenseInput) => Promise<void>;
  onDone: (importedCount: number, skippedDuplicates: number) => void;
  onToast: (msg: string, isError?: boolean) => void;
}

export function FideuramImportModal({
  open,
  onClose,
  groupId,
  existingExpenses,
  personalShares = [],
  currentUserId,
  baseCurrency,
  onImportExpense,
  onDone,
  onToast,
}: FideuramImportModalProps) {
  const [rows, setRows] = useState<FideuramRow[] | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [matchesByKey, setMatchesByKey] = useState<Map<string, SharedMatchResult>>(new Map());

  const candidateRows = (rows ?? []).filter((r) => !r.error && !r.isDuplicate);
  const validNewRows = candidateRows.filter((r) => selectedKeys.has(r.importKey));
  const duplicateRows = (rows ?? []).filter((r) => !r.error && r.isDuplicate);
  const errorRows = (rows ?? []).filter((r) => !!r.error);
  const exactMatchedCount = candidateRows.filter((r) => matchesByKey.get(r.importKey)?.kind === 'exact').length;

  const reset = () => {
    setRows(null);
    setFileName('');
    setError(null);
    setProgress({ done: 0, total: 0 });
    setSelectedKeys(new Set());
    setMatchesByKey(new Map());
  };

  const handleClose = () => {
    if (importing) return;
    reset();
    onClose();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoading(true);
    setError(null);
    setFileName(file.name);
    try {
      const parsed = await readFideuramExcelFile(file, existingExpenses);
      const nextMatches = new Map<string, SharedMatchResult>();
      const nextSelected = new Set<string>();
      for (const r of parsed) {
        if (r.error || r.isDuplicate) continue;
        const m = matchFideuramRowWithShares(r.date, r.amount, personalShares, 3);
        if (m) nextMatches.set(r.importKey, m);
        // Se c'è un match esatto (±3 giorni) lo saltiamo di default per evitare doppioni.
        if (m?.kind !== 'exact') {
          nextSelected.add(r.importKey);
        }
      }
      setMatchesByKey(nextMatches);
      setSelectedKeys(nextSelected);
      setRows(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore nella lettura del file Excel.');
      setRows(null);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!validNewRows.length) return;
    setImporting(true);
    setProgress({ done: 0, total: validNewRows.length });
    let imported = 0;
    try {
      for (const row of validNewRows) {
        const absAmount = Math.abs(row.amount);
        const input: ExpenseInput = {
          groupId,
          description: row.operation.slice(0, 120),
          category: row.mappedCategoryKey,
          categoryLabel: row.mappedCategoryLabel,
          expenseDate: row.date,
          amount: absAmount,
          currency: row.currency || baseCurrency,
          exchangeRate: 1,
          rateDate: row.date,
          rateIsManual: false,
          baseAmount: absAmount,
          paidBy: currentUserId,
          splitMode: 'exact',
          splits: [
            {
              userId: currentUserId,
              amount: absAmount,
              baseAmount: absAmount,
              percentage: 100,
            },
          ],
          note: buildFideuramExpenseNotes(row),
        };
        await onImportExpense(input);
        imported++;
        setProgress({ done: imported, total: validNewRows.length });
      }
      onDone(imported, duplicateRows.length);
      reset();
      onClose();
    } catch (err) {
      onToast(
        err instanceof Error
          ? `Importazione interrotta dopo ${imported} movimenti: ${err.message}`
          : 'Errore durante l’importazione.',
        true
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Importa Excel Fideuram"
      onClose={handleClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={importing}>
            Annulla
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={importing || loading || validNewRows.length === 0}
            onClick={handleConfirmImport}
          >
            {importing
              ? `Importazione ${progress.done}/${progress.total}...`
              : validNewRows.length > 0
                ? `Importa ${validNewRows.length} ${validNewRows.length === 1 ? 'movimento' : 'movimenti'}`
                : 'Importa'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <p className="text-secondary" style={{ fontSize: 13.5, margin: 0 }}>
          Carica il file <strong>.xlsx</strong> esportato da Fideuram. Vengono importate sia le
          <strong> entrate</strong> che le <strong>uscite</strong> contabilizzate, mappate alle
          tue 15 categorie. I movimenti già importati vengono saltati automaticamente.
        </p>

        <label
          className="card-subtle"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            cursor: importing || loading ? 'not-allowed' : 'pointer',
            border: '1px dashed var(--border-strong)',
          }}
        >
          {rows ? <FileSpreadsheet size={20} /> : <Upload size={20} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              {loading
                ? 'Lettura del file in corso...'
                : fileName || 'Scegli file Excel Fideuram (.xlsx)'}
            </div>
            <div className="text-secondary" style={{ fontSize: 12 }}>
              Massimo 2 MB · Elaborazione locale nel browser
            </div>
          </div>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={handleFileChange}
            disabled={loading || importing}
            style={{ display: 'none' }}
          />
        </label>

        {error && (
          <div
            className="card-subtle"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: 'var(--danger, #b91c1c)',
              fontSize: 13,
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {rows && (
          <div className="form-stack" style={{ gap: 10 }}>
            <div
              className="card-subtle"
              style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} style={{ color: '#15803d' }} />
                <strong>{validNewRows.length}</strong> nuovi da importare
              </span>
              <span className="text-secondary">
                <strong>{duplicateRows.length}</strong> duplicati saltati
              </span>
              {exactMatchedCount > 0 && (
                <span style={{ color: '#b45309' }}>
                  <strong>{exactMatchedCount}</strong> già in gruppi condivisi
                </span>
              )}
              {errorRows.length > 0 && (
                <span className="text-secondary">
                  <strong>{errorRows.length}</strong> esclusi (non contabilizzati o non validi)
                </span>
              )}
            </div>

            {candidateRows.length > 0 && (
              <div
                style={{
                  maxHeight: 280,
                  overflowY: 'auto',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                }}
              >
                {candidateRows.slice(0, 80).map((row) => {
                  const match = matchesByKey.get(row.importKey);
                  const checked = selectedKeys.has(row.importKey);
                  return (
                    <label
                      key={row.importKey}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 12px',
                        borderBottom: '1px solid var(--border)',
                        fontSize: 13,
                        cursor: 'pointer',
                        opacity: checked ? 1 : 0.65,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedKeys((prev) => {
                            const next = new Set(prev);
                            if (next.has(row.importKey)) next.delete(row.importKey);
                            else next.add(row.importKey);
                            return next;
                          });
                        }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 500,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {row.operation}
                        </div>
                        <div className="text-secondary" style={{ fontSize: 11.5 }}>
                          {row.date} · {row.mappedCategoryLabel}
                        </div>
                        {match?.kind === 'exact' && (
                          <div style={{ fontSize: 11, color: '#b45309', marginTop: 2 }}>
                            Match esatto in <strong>{match.share.sourceGroupName}</strong> ({match.share.expenseDate}): salta per evitare doppioni
                          </div>
                        )}
                        {match?.kind === 'possible_advance' && (
                          <div style={{ fontSize: 11, color: '#0369a1', marginTop: 2 }}>
                            Possibile anticipo (in <strong>{match.share.sourceGroupName}</strong> hai messo {formatMoney(match.share.totalAmount, match.share.currency)} il {match.share.expenseDate})
                          </div>
                        )}
                      </div>
                      <div
                        style={{
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          color: row.amount > 0 ? '#15803d' : undefined,
                        }}
                      >
                        {row.amount > 0 ? '+' : ''}
                        {formatMoney(row.amount, row.currency || baseCurrency)}
                      </div>
                    </label>
                  );
                })}
                {candidateRows.length > 80 && (
                  <div className="text-secondary" style={{ padding: '8px 12px', fontSize: 12 }}>
                    … e altri {candidateRows.length - 80} movimenti
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
