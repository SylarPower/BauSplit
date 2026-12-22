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
