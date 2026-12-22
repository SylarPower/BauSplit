import type { DataRepository } from './repository';
import type { Expense, ExpenseGroup, GroupMember, GroupOverview } from '../types';

const PERSONAL_GROUPS_STORAGE_KEY = 'bausplit_personal_group_ids';
export const PERSONAL_GROUP_MARKER = '[Gruppo personale]';

function readStoredPersonalGroupIds(): Set<string> {
  try {
    const raw = localStorage.getItem(PERSONAL_GROUPS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markPersonalGroupId(groupId: string): void {
  const ids = readStoredPersonalGroupIds();
  ids.add(groupId);
  try {
    localStorage.setItem(PERSONAL_GROUPS_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // ignore storage errors
  }
}

export function isPersonalGroup(group: ExpenseGroup, members: GroupMember[]): boolean {
  if (readStoredPersonalGroupIds().has(group.id)) return true;
  if (group.description?.includes(PERSONAL_GROUP_MARKER)) return true;
  if (group.everShared) return false;
  const activeMembers = members.filter((m) => m.leftAt === null && !m.removedAt);
  return activeMembers.length === 1 && group.quickCreatorSeat === null && group.name.trim().toLowerCase() === 'personale';
}

export interface PersonalShareItem {
  id: string;
  sourceGroupId: string;
  sourceGroupName: string;
  description: string;
  category: string;
  categoryLabel: string;
  expenseDate: string;
  currency: string;
  baseCurrency: string;
  myAmount: number;
  myBaseAmount: number;
  totalAmount: number;
  paidByMe: boolean;
  paidByName: string;
  note: string;
}

/**
 * Carica in sola lettura le quote di spesa che riguardano l'utente negli altri gruppi.
 */
export async function loadPersonalSharesFromOtherGroups(
  repo: DataRepository,
  allGroups: GroupOverview[],
  currentGroupId: string,
  actorId: string
): Promise<PersonalShareItem[]> {
  const otherGroups = allGroups.filter(
    (g) => g.group.id !== currentGroupId && !isPersonalGroup(g.group, g.members)
  );
  if (!otherGroups.length) return [];

  const results: PersonalShareItem[] = [];

  await Promise.all(
    otherGroups.map(async (overview) => {
      try {
        const gData = await repo.getGroupData(overview.group.id);
        const mySeat = gData.members.find(
          (m) => m.ownerId === actorId || m.userId === actorId
        );
        if (!mySeat) return;

        const memberNames = new Map(gData.members.map((m) => [m.userId, m.displayName]));

        for (const exp of gData.expenses as Expense[]) {
          const mySplit = exp.splits.find((s) => s.userId === mySeat.userId);
          if (!mySplit || mySplit.amount === 0) continue;

          results.push({
            id: `share:${overview.group.id}:${exp.id}`,
            sourceGroupId: overview.group.id,
            sourceGroupName: overview.group.name,
            description: exp.description,
            category: exp.category,
            categoryLabel: exp.categoryLabel,
            expenseDate: exp.expenseDate,
            currency: exp.currency,
            baseCurrency: gData.group.baseCurrency,
            myAmount: mySplit.amount,
            myBaseAmount: mySplit.baseAmount,
            totalAmount: exp.amount,
            paidByMe: exp.paidBy === mySeat.userId,
            paidByName: memberNames.get(exp.paidBy) ?? '—',
            note: exp.note,
          });
        }
      } catch {
        // Salta eventuali gruppi non caricabili senza bloccare la vista personale
      }
    })
  );

  results.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  return results;
}

export interface PersonalSummary {
  totalSpent: number;
  totalIncome: number;
  net: number;
  spentCount: number;
  incomeCount: number;
  transferCount: number;
  totalCount: number;
}

export function isIncomeEntry(exp: Pick<Expense, 'category' | 'note'>): boolean {
  return (
    exp.category === 'stipendi' ||
    exp.category === 'rendite' ||
    (exp.note ?? '').includes('[Entrata]')
  );
}

/**
 * Calcola il bilancio personale distinguendo Uscite, Entrate e Trasferimenti (esclusi dai totali).
 */
export function computePersonalSummary(
  entries: Pick<Expense, 'category' | 'note' | 'baseAmount'>[]
): PersonalSummary {
  let totalSpent = 0;
  let totalIncome = 0;
  let spentCount = 0;
  let incomeCount = 0;
  let transferCount = 0;

  for (const exp of entries) {
    if (exp.category === 'trasferimenti') {
      transferCount++;
      continue;
    }
    if (isIncomeEntry(exp)) {
      totalIncome += exp.baseAmount;
      incomeCount++;
    } else {
      totalSpent += exp.baseAmount;
      spentCount++;
    }
  }

  return {
    totalSpent: Math.round(totalSpent * 100) / 100,
    totalIncome: Math.round(totalIncome * 100) / 100,
    net: Math.round((totalIncome - totalSpent) * 100) / 100,
    spentCount,
    incomeCount,
    transferCount,
    totalCount: spentCount + incomeCount + transferCount,
  };
}

export function currentMonthPrefix(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function filterEntriesByMonth<T extends { expenseDate: string }>(
  entries: T[],
  monthPrefix: string
): T[] {
  return entries.filter((e) => e.expenseDate.startsWith(monthPrefix));
}

export function formatMonthHeadingIT(monthPrefix: string): string {
  const [y, m] = monthPrefix.split('-').map(Number);
  if (!y || !m) return monthPrefix;
  const date = new Date(y, m - 1, 1);
  const label = date.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function daysDiff(dateA: string, dateB: string): number {
  const a = Date.parse(dateA);
  const b = Date.parse(dateB);
  if (Number.isNaN(a) || Number.isNaN(b)) return Infinity;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

export interface SharedMatchResult {
  kind: 'exact' | 'possible_advance';
  share: PersonalShareItem;
}

/**
 * Confronta una riga Fideuram (uscita) con le spese pagate dall'utente nei gruppi condivisi entro ±3 giorni.
 * - exact: stesso importo esatto (tolleranza 0.01) → segnala e salta di default.
 * - possible_advance: importo Fideuram maggiore dell'importo nel gruppo → segnala come possibile anticipo.
 */
export function matchFideuramRowWithShares(
  rowDate: string,
  rowAmount: number,
  shares: PersonalShareItem[],
  windowDays = 3
): SharedMatchResult | null {
  if (rowAmount >= 0) return null; // solo uscite
  const absRow = Math.abs(rowAmount);

  const nearby = shares.filter(
    (s) => s.paidByMe && daysDiff(s.expenseDate, rowDate) <= windowDays
  );
  if (!nearby.length) return null;

  const exact = nearby.find((s) => Math.abs(s.totalAmount - absRow) < 0.01);
  if (exact) return { kind: 'exact', share: exact };

  const advance = nearby.find((s) => absRow > s.totalAmount + 0.01);
  if (advance) return { kind: 'possible_advance', share: advance };

  return null;
}

const PERSONAL_MONTH_SNAPSHOT_PREFIX = 'bausplit_personal_month_snapshot_';

export interface PersonalMonthSnapshot {
  month: string;
  totalSpent: number;
  totalCount: number;
}

export function savePersonalMonthSnapshot(groupId: string, snapshot: PersonalMonthSnapshot): void {
  try {
    localStorage.setItem(PERSONAL_MONTH_SNAPSHOT_PREFIX + groupId, JSON.stringify(snapshot));
  } catch {
    // ignore storage errors
  }
}

export function readPersonalMonthSnapshot(groupId: string): PersonalMonthSnapshot | null {
  try {
    const raw = localStorage.getItem(PERSONAL_MONTH_SNAPSHOT_PREFIX + groupId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersonalMonthSnapshot;
    if (!parsed || typeof parsed.month !== 'string' || typeof parsed.totalSpent !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
