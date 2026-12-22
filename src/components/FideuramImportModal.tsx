import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { formatMoney } from '../lib/currencies';
import {
  buildFideuramExpenseNotes,
  readFideuramExcelFile,
  type FideuramRow,
} from '../lib/fideuramImport';
import type { Expense, ExpenseInput } from '../types';
import { Modal } from './Modal';

interface FideuramImportModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  existingExpenses: Expense[];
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

  const validNewRows = (rows ?? []).filter((r) => !r.error && !r.isDuplicate);
  const duplicateRows = (rows ?? []).filter((r) => !r.error && r.isDuplicate);
  const errorRows = (rows ?? []).filter((r) => !!r.error);

  const reset = () => {
    setRows(null);
    setFileName('');
    setError(null);
    setProgress({ done: 0, total: 0 });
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
              {errorRows.length > 0 && (
                <span className="text-secondary">
                  <strong>{errorRows.length}</strong> esclusi (non contabilizzati o non validi)
                </span>
              )}
            </div>

            {validNewRows.length > 0 && (
              <div
                style={{
                  maxHeight: 260,
                  overflowY: 'auto',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                }}
              >
                {validNewRows.slice(0, 50).map((row) => (
                  <div
                    key={row.importKey}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 12px',
                      borderBottom: '1px solid var(--border)',
                      fontSize: 13,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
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
                  </div>
                ))}
                {validNewRows.length > 50 && (
                  <div className="text-secondary" style={{ padding: '8px 12px', fontSize: 12 }}>
                    … e altri {validNewRows.length - 50} movimenti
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
