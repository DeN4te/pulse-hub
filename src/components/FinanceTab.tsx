import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flame,
  Pencil,
  PiggyBank,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  Account,
  AppSettings,
  Category,
  Currency,
  ExpenseScope,
  FinanceState,
  RecurringPayment,
  SavingsGoal,
  Transaction,
  TransactionType,
} from '../types';
import { formatMoney, todayIso } from '../lib/db';
import { hapticSuccess, hapticTap } from '../lib/haptics';
import { DonutChart, GroupedBarChart } from './charts/SvgCharts';

interface Props {
  finance: FinanceState;
  settings: AppSettings;
  quickOpenSignal?: { type: TransactionType; seq: number } | null;
  onChangeFinance: (next: FinanceState) => void;
  onChangeSettings: (next: AppSettings) => void;
}

const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];
const SHORT_MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
const EMOJI_CHOICES = ['💸', '🍕', '🚕', '🎮', '⚡', '💎', '📱', '🏋️', '🎬', '💻', '📦', '🎯'];
const COLOR_CHOICES = ['#34d399', '#fb923c', '#38bdf8', '#f472b6', '#a78bfa', '#facc15', '#818cf8'];

function monthKeyFromDate(dateStr: string): string {
  return dateStr.slice(0, 7);
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m - 1] || ''} ${y}`;
}

function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Safe inline + / - calculator (no eval) */
function evalSimpleMath(raw: string): number {
  const clean = raw.replace(/\s+/g, '').replace(/,/g, '.');
  if (!clean) return 0;
  const tokens = clean.match(/[+-]?[^+-]+/g);
  if (!tokens) return parseFloat(clean) || 0;
  let sum = 0;
  for (const tk of tokens) {
    const n = parseFloat(tk);
    if (!isNaN(n)) sum += n;
  }
  return Math.max(0, Math.round(sum * 100000) / 100000);
}

export const FinanceTab: React.FC<Props> = ({
  finance,
  settings,
  quickOpenSignal,
  onChangeFinance,
  onChangeSettings,
}) => {
  const today = todayIso();
  const [selectedMonth, setSelectedMonth] = useState<string>(() => today.slice(0, 7));
  const [scopeFilter, setScopeFilter] = useState<'all' | ExpenseScope>('all');
  const [selectedCategorySlice, setSelectedCategorySlice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [refreshingRates, setRefreshingRates] = useState(false);

  // Transaction modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txAccountId, setTxAccountId] = useState<string>(finance.accounts[0]?.id || '');
  const [txToAccountId, setTxToAccountId] = useState<string>(finance.accounts[1]?.id || '');
  const [txToAmount, setTxToAmount] = useState('');
  const [txCategoryId, setTxCategoryId] = useState<string>('cat-food');
  const [txScope, setTxScope] = useState<ExpenseScope>('personal');
  const [txDate, setTxDate] = useState<string>(today);
  const [txNote, setTxNote] = useState('');

  // Custom category creator inside tx modal
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('💸');

  // Account modal
  const [accModal, setAccModal] = useState<{ mode: 'edit' | 'new'; account?: Account } | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'card' | 'cash' | 'crypto'>('card');
  const [accCurrency, setAccCurrency] = useState<Currency>('RUB');
  const [accBalance, setAccBalance] = useState('');

  // Budget & Income goal modals
  const [budgetCat, setBudgetCat] = useState<Category | null>(null);
  const [budgetValue, setBudgetValue] = useState('');
  const [incomeGoalModal, setIncomeGoalModal] = useState(false);
  const [incomeGoalVal, setIncomeGoalVal] = useState(String(settings.monthlyIncomeGoal ?? 100000));

  // Recurring & Goals modals
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [recName, setRecName] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recAccountId, setRecAccountId] = useState(finance.accounts[0]?.id || '');
  const [recCategoryId, setRecCategoryId] = useState('cat-work-soft');
  const [recDay, setRecDay] = useState('1');

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalEmoji, setGoalEmoji] = useState('🎯');
  const [topUpGoal, setTopUpGoal] = useState<SavingsGoal | null>(null);
  const [topUpAmount, setTopUpAmount] = useState('');

  useEffect(() => {
    if (quickOpenSignal) {
      openNewTx(quickOpenSignal.type);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickOpenSignal?.seq]);

  const rates = settings.ratesToRub;
  const hide = !!settings.hideBalances;
  const mask = (s: string) => (hide ? '•••• ₽' : s);
  const incomeGoal = settings.monthlyIncomeGoal ?? 100000;

  const netWorthRub = useMemo(() => {
    return finance.accounts.reduce((sum, acc) => sum + acc.balance * (rates[acc.currency] ?? 1), 0);
  }, [finance.accounts, rates]);

  const prevMonth = useMemo(() => shiftMonth(selectedMonth, -1), [selectedMonth]);

  const monthTransactions = useMemo(
    () => finance.transactions.filter((t) => monthKeyFromDate(t.date) === selectedMonth),
    [finance.transactions, selectedMonth]
  );

  const prevMonthTransactions = useMemo(
    () => finance.transactions.filter((t) => monthKeyFromDate(t.date) === prevMonth),
    [finance.transactions, prevMonth]
  );

  const scopedMonthTx = useMemo(() => {
    if (scopeFilter === 'all') return monthTransactions;
    return monthTransactions.filter((t) => t.scope === scopeFilter);
  }, [monthTransactions, scopeFilter]);

  const { totalIncome, totalExpense } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const t of scopedMonthTx) {
      if (t.type === 'income') inc += t.amountRub;
      else if (t.type === 'expense') exp += t.amountRub;
    }
    return { totalIncome: inc, totalExpense: exp };
  }, [scopedMonthTx]);

  const netCashflow = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100) : null;
  const incomePct = incomeGoal > 0 ? Math.min(100, Math.round((totalIncome / incomeGoal) * 100)) : 0;

  // Burn Rate & Safe-to-Spend
  const burnStats = useMemo(() => {
    const totalBudget = finance.categories
      .filter((c) => c.type === 'expense' && (scopeFilter === 'all' || c.scope === scopeFilter))
      .reduce((s, c) => s + (c.monthlyBudget || 0), 0);

    const totalDays = daysInMonth(selectedMonth);
    const isCurrent = selectedMonth === today.slice(0, 7);
    const elapsed = isCurrent ? Math.max(1, parseInt(today.slice(8, 10), 10)) : totalDays;
    const remainingDays = isCurrent ? Math.max(1, totalDays - elapsed + 1) : 1;

    const avgDaily = Math.round(totalExpense / elapsed);
    const projected = Math.round(avgDaily * totalDays);
    const safeDaily = totalBudget > 0 ? Math.round((totalBudget - totalExpense) / remainingDays) : null;

    return { totalBudget, avgDaily, projected, safeDaily, isCurrent };
  }, [finance.categories, scopeFilter, selectedMonth, today, totalExpense]);

  // Category spend breakdown + MoM comparison
  const expenseByCategory = useMemo(() => {
    const curMap = new Map<string, number>();
    const prevMap = new Map<string, number>();
    for (const t of scopedMonthTx) {
      if (t.type === 'expense' && t.categoryId) {
        curMap.set(t.categoryId, (curMap.get(t.categoryId) || 0) + t.amountRub);
      }
    }
    for (const t of prevMonthTransactions) {
      if (t.type === 'expense' && t.categoryId && (scopeFilter === 'all' || t.scope === scopeFilter)) {
        prevMap.set(t.categoryId, (prevMap.get(t.categoryId) || 0) + t.amountRub);
      }
    }
    return finance.categories
      .filter((c) => c.type === 'expense' && (scopeFilter === 'all' || c.scope === scopeFilter))
      .map((c) => {
        const spent = curMap.get(c.id) || 0;
        const prevSpent = prevMap.get(c.id) || 0;
        const deltaPct = prevSpent > 0 ? Math.round(((spent - prevSpent) / prevSpent) * 100) : null;
        return { category: c, spent, prevSpent, deltaPct };
      })
      .sort((a, b) => b.spent - a.spent);
  }, [scopedMonthTx, prevMonthTransactions, finance.categories, scopeFilter]);

  const smartInsights = useMemo(() => {
    const insights: string[] = [];
    const biggestTx = [...scopedMonthTx]
      .filter((t) => t.type === 'expense')
      .sort((a, b) => b.amountRub - a.amountRub)[0];
    if (biggestTx) {
      const c = finance.categories.find((x) => x.id === biggestTx.categoryId);
      insights.push(
        `Самая крупная трата: ${formatMoney(biggestTx.amountRub)} (${c?.name || 'расход'}${
          biggestTx.note ? ` · ${biggestTx.note}` : ''
        })`
      );
    }
    const spike = expenseByCategory.find((x) => x.deltaPct !== null && x.deltaPct >= 25 && x.spent > 1500);
    if (spike) {
      insights.push(`Рост vs прошлый месяц: ${spike.category.emoji} ${spike.category.name} (+${spike.deltaPct}%)`);
    }
    const overCats = expenseByCategory.filter(
      (x) => x.category.monthlyBudget && x.spent > x.category.monthlyBudget
    );
    if (overCats.length > 0) {
      insights.push(
        `Пробит лимит в ${overCats.length} кат.: ${overCats.map((x) => x.category.name).join(', ')}`
      );
    }
    return insights;
  }, [scopedMonthTx, expenseByCategory, finance.categories]);

  const donutSlices = useMemo(
    () =>
      expenseByCategory
        .filter((x) => x.spent > 0)
        .map((x) => ({
          id: x.category.id,
          label: x.category.name,
          value: x.spent,
          color: x.category.color,
        })),
    [expenseByCategory]
  );

  const sixMonthData = useMemo(() => {
    const months: string[] = [];
    for (let i = -5; i <= 0; i++) months.push(shiftMonth(selectedMonth, i));
    return months.map((ym) => {
      const m = parseInt(ym.split('-')[1], 10);
      let income = 0;
      let expense = 0;
      for (const t of finance.transactions) {
        if (monthKeyFromDate(t.date) !== ym) continue;
        if (scopeFilter !== 'all' && t.scope !== scopeFilter) continue;
        if (t.type === 'income') income += t.amountRub;
        else if (t.type === 'expense') expense += t.amountRub;
      }
      return { label: SHORT_MONTHS[m - 1] || ym, income, expense };
    });
  }, [finance.transactions, selectedMonth, scopeFilter]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedMonthTx
      .filter((t) => {
        if (selectedCategorySlice && t.categoryId !== selectedCategorySlice) return false;
        if (!q) return true;
        const cat = finance.categories.find((c) => c.id === t.categoryId);
        const acc = finance.accounts.find((a) => a.id === t.accountId);
        return (
          t.note.toLowerCase().includes(q) ||
          (cat?.name.toLowerCase().includes(q) ?? false) ||
          (acc?.name.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [scopedMonthTx, selectedCategorySlice, search, finance.categories, finance.accounts]);

  const groupedByDate = useMemo(() => {
    const groups: { date: string; items: Transaction[] }[] = [];
    for (const tx of filteredList) {
      const last = groups[groups.length - 1];
      if (!last || last.date !== tx.date) groups.push({ date: tx.date, items: [tx] });
      else last.items.push(tx);
    }
    return groups;
  }, [filteredList]);

  async function handleRefreshRates() {
    hapticTap();
    setRefreshingRates(true);
    try {
      const [cbrRes, cgRes] = await Promise.allSettled([
        fetch('https://www.cbr-xml-daily.ru/daily_json.js').then((r) => r.json()),
        fetch(
          'https://api.coingecko.com/api/v3/simple/price?ids=tether,the-open-network,bitcoin&vs_currencies=rub'
        ).then((r) => r.json()),
      ]);
      const nextRates = { ...rates };
      if (cbrRes.status === 'fulfilled' && cbrRes.value?.Valute?.USD?.Value) {
        nextRates.USD = Math.round(cbrRes.value.Valute.USD.Value * 100) / 100;
        nextRates.USDT = nextRates.USD;
      }
      if (cgRes.status === 'fulfilled') {
        if (cgRes.value?.tether?.rub) nextRates.USDT = Math.round(cgRes.value.tether.rub * 100) / 100;
        if (cgRes.value?.['the-open-network']?.rub) nextRates.TON = Math.round(cgRes.value['the-open-network'].rub);
        if (cgRes.value?.bitcoin?.rub) nextRates.BTC = Math.round(cgRes.value.bitcoin.rub);
      }
      onChangeSettings({ ...settings, ratesToRub: nextRates });
      hapticSuccess();
    } catch {
      // ignore offline
    } finally {
      setRefreshingRates(false);
    }
  }

  function openNewTx(defaultType: TransactionType = 'expense') {
    hapticTap();
    setEditingTxId(null);
    setTxType(defaultType);
    setTxAmount('');
    const firstAcc = finance.accounts[0]?.id || '';
    const secondAcc = finance.accounts[1]?.id || firstAcc;
    setTxAccountId(firstAcc);
    setTxToAccountId(secondAcc);
    setTxToAmount('');
    const cats = finance.categories.filter((c) => c.type === (defaultType === 'income' ? 'income' : 'expense'));
    setTxCategoryId(cats[0]?.id || '');
    setTxScope(cats[0]?.scope || 'personal');
    setTxDate(todayIso());
    setTxNote('');
    setNewCatOpen(false);
    setTxModalOpen(true);
  }

  function openEditTx(tx: Transaction) {
    setEditingTxId(tx.id);
    setTxType(tx.type);
    setTxAmount(String(tx.amount));
    setTxAccountId(tx.accountId);
    setTxToAccountId(tx.toAccountId || finance.accounts[1]?.id || '');
    setTxToAmount(tx.toAmount ? String(tx.toAmount) : '');
    setTxCategoryId(tx.categoryId || '');
    setTxScope(tx.scope);
    setTxDate(tx.date);
    setTxNote(tx.note);
    setNewCatOpen(false);
    setTxModalOpen(true);
  }

  function applyBalanceDelta(accounts: Account[], tx: Transaction, sign: 1 | -1): Account[] {
    return accounts.map((acc) => {
      if (tx.type === 'expense' && acc.id === tx.accountId) {
        return { ...acc, balance: Math.round((acc.balance - sign * tx.amount) * 100000) / 100000 };
      }
      if (tx.type === 'income' && acc.id === tx.accountId) {
        return { ...acc, balance: Math.round((acc.balance + sign * tx.amount) * 100000) / 100000 };
      }
      if (tx.type === 'transfer') {
        if (acc.id === tx.accountId) {
          return { ...acc, balance: Math.round((acc.balance - sign * tx.amount) * 100000) / 100000 };
        }
        if (acc.id === tx.toAccountId) {
          const credit = tx.toAmount ?? tx.amount;
          return { ...acc, balance: Math.round((acc.balance + sign * credit) * 100000) / 100000 };
        }
      }
      return acc;
    });
  }

  function handleSaveTx(e: React.FormEvent) {
    e.preventDefault();
    const num = evalSimpleMath(txAmount);
    if (!num || num <= 0) return;
    const srcAcc = finance.accounts.find((a) => a.id === txAccountId) || finance.accounts[0];
    if (!srcAcc) return;

    let accounts = [...finance.accounts];
    let transactions = [...finance.transactions];

    if (editingTxId) {
      const prev = transactions.find((t) => t.id === editingTxId);
      if (prev) {
        accounts = applyBalanceDelta(accounts, prev, -1);
        transactions = transactions.filter((t) => t.id !== editingTxId);
      }
    }

    const dstAcc = finance.accounts.find((a) => a.id === txToAccountId);
    const parsedTo = evalSimpleMath(txToAmount);
    const rate = rates[srcAcc.currency] ?? 1;

    const newTx: Transaction = {
      id: editingTxId || `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: txType,
      amount: num,
      currency: srcAcc.currency,
      amountRub: Math.round(num * rate),
      accountId: srcAcc.id,
      toAccountId: txType === 'transfer' ? dstAcc?.id : undefined,
      toAmount:
        txType === 'transfer' && dstAcc && dstAcc.currency !== srcAcc.currency && parsedTo > 0
          ? parsedTo
          : undefined,
      categoryId: txType === 'transfer' ? undefined : txCategoryId,
      scope: txScope,
      date: txDate || todayIso(),
      note: txNote.trim(),
      createdAt: new Date().toISOString(),
    };

    accounts = applyBalanceDelta(accounts, newTx, 1);
    transactions.unshift(newTx);
    onChangeFinance({ ...finance, accounts, transactions });
    hapticSuccess();
    setTxModalOpen(false);
  }

  function handleDeleteTx(tx: Transaction) {
    hapticTap();
    const accounts = applyBalanceDelta(finance.accounts, tx, -1);
    const transactions = finance.transactions.filter((t) => t.id !== tx.id);
    onChangeFinance({ ...finance, accounts, transactions });
  }

  function handleCreateCategory() {
    if (!newCatName.trim()) return;
    const catType = txType === 'income' ? 'income' : 'expense';
    const created: Category = {
      id: `cat-${Date.now()}`,
      name: newCatName.trim(),
      type: catType,
      scope: txScope,
      emoji: newCatEmoji,
      color: COLOR_CHOICES[finance.categories.length % COLOR_CHOICES.length],
    };
    onChangeFinance({ ...finance, categories: [...finance.categories, created] });
    setTxCategoryId(created.id);
    setNewCatName('');
    setNewCatOpen(false);
  }

  function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!accModal) return;
    const bal = parseFloat(accBalance.replace(',', '.')) || 0;
    const colors = ['#facc15', '#22c55e', '#38bdf8', '#2dd4bf', '#a78bfa', '#fb7185'];
    if (accModal.mode === 'new') {
      const next: Account = {
        id: `acc-${Date.now()}`,
        name: accName.trim() || 'Новый счёт',
        type: accType,
        currency: accCurrency,
        balance: bal,
        color: colors[finance.accounts.length % colors.length],
      };
      onChangeFinance({ ...finance, accounts: [...finance.accounts, next] });
    } else if (accModal.account) {
      const nextAccounts = finance.accounts.map((a) =>
        a.id === accModal.account!.id
          ? { ...a, name: accName.trim() || a.name, type: accType, currency: accCurrency, balance: bal }
          : a
      );
      onChangeFinance({ ...finance, accounts: nextAccounts });
    }
    setAccModal(null);
  }

  function handleDeleteAccount(id: string) {
    if (finance.accounts.length <= 1) return;
    onChangeFinance({
      ...finance,
      accounts: finance.accounts.filter((a) => a.id !== id),
    });
    setAccModal(null);
  }

  function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!budgetCat) return;
    const val = Math.max(0, Math.round(parseFloat(budgetValue.replace(',', '.')) || 0));
    const categories = finance.categories.map((c) =>
      c.id === budgetCat.id ? { ...c, monthlyBudget: val > 0 ? val : undefined } : c
    );
    onChangeFinance({ ...finance, categories });
    setBudgetCat(null);
  }

  function handleAddRecurring(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(recAmount.replace(',', '.')) || 0;
    if (!recName.trim() || amt <= 0) return;
    const acc = finance.accounts.find((a) => a.id === recAccountId) || finance.accounts[0];
    const cat = finance.categories.find((c) => c.id === recCategoryId);
    const item: RecurringPayment = {
      id: `rec-${Date.now()}`,
      name: recName.trim(),
      amount: amt,
      currency: acc?.currency || 'RUB',
      accountId: acc?.id || '',
      categoryId: recCategoryId,
      scope: cat?.scope || 'personal',
      dayOfMonth: Math.min(31, Math.max(1, parseInt(recDay, 10) || 1)),
      emoji: cat?.emoji || '🔁',
    };
    onChangeFinance({ ...finance, recurring: [...(finance.recurring || []), item] });
    setRecName('');
    setRecAmount('');
    setRecModalOpen(false);
  }

  function handleExecuteRecurring(rec: RecurringPayment) {
    const acc = finance.accounts.find((a) => a.id === rec.accountId) || finance.accounts[0];
    if (!acc) return;
    const rate = rates[acc.currency] ?? 1;
    const tx: Transaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type: 'expense',
      amount: rec.amount,
      currency: acc.currency,
      amountRub: Math.round(rec.amount * rate),
      accountId: acc.id,
      categoryId: rec.categoryId,
      scope: rec.scope,
      date: todayIso(),
      note: rec.name,
      createdAt: new Date().toISOString(),
    };
    const accounts = applyBalanceDelta(finance.accounts, tx, 1);
    onChangeFinance({ ...finance, accounts, transactions: [tx, ...finance.transactions] });
    hapticSuccess();
  }

  function handleAddGoal(e: React.FormEvent) {
    e.preventDefault();
    const target = parseFloat(goalTarget.replace(',', '.')) || 0;
    if (!goalName.trim() || target <= 0) return;
    const g: SavingsGoal = {
      id: `goal-${Date.now()}`,
      name: goalName.trim(),
      targetRub: Math.round(target),
      currentRub: 0,
      emoji: goalEmoji,
      color: COLOR_CHOICES[(finance.goals?.length || 0) % COLOR_CHOICES.length],
    };
    onChangeFinance({ ...finance, goals: [...(finance.goals || []), g] });
    setGoalName('');
    setGoalTarget('');
    setGoalModalOpen(false);
  }

  function handleTopUpGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!topUpGoal) return;
    const add = parseFloat(topUpAmount.replace(',', '.')) || 0;
    if (add <= 0) return;
    const goals = (finance.goals || []).map((g) =>
      g.id === topUpGoal.id ? { ...g, currentRub: Math.round(g.currentRub + add) } : g
    );
    onChangeFinance({ ...finance, goals });
    hapticSuccess();
    setTopUpGoal(null);
    setTopUpAmount('');
  }

  const activeCategories = finance.categories.filter(
    (c) => c.type === (txType === 'income' ? 'income' : 'expense')
  );
  const srcAccObj = finance.accounts.find((a) => a.id === txAccountId);
  const dstAccObj = finance.accounts.find((a) => a.id === txToAccountId);
  const recurringList = finance.recurring || [];
  const goalsList = finance.goals || [];
  const recurringMonthlyRub = recurringList.reduce(
    (s, r) => s + r.amount * (rates[r.currency] ?? 1),
    0
  );

  return (
    <div className="animate-fade-up space-y-4 pb-28">
      {/* Net Worth & Income Goal Hero */}
      <div className="hero-card rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
            Общий капитал
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                hapticTap();
                onChangeSettings({ ...settings, hideBalances: !hide });
              }}
              className="rounded-full bg-white/5 p-1.5 text-zinc-300 active:scale-95"
              aria-label="Скрыть баланс"
            >
              {hide ? <EyeOff className="h-3.5 w-3.5 text-indigo-300" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={handleRefreshRates}
              className="flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 active:scale-95"
            >
              <RefreshCw className={`h-3 w-3 ${refreshingRates ? 'animate-spin' : ''}`} />
              USDT {rates.USDT} ₽
            </button>
          </div>
        </div>
        <div className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums text-white">
          {mask(formatMoney(netWorthRub, 'RUB'))}
        </div>

        {/* Accounts Strip */}
        <div className="no-scrollbar mt-4 flex gap-2.5 overflow-x-auto pb-1">
          {finance.accounts.map((acc) => {
            const rubEq = acc.balance * (rates[acc.currency] ?? 1);
            return (
              <button
                key={acc.id}
                onClick={() => {
                  setAccModal({ mode: 'edit', account: acc });
                  setAccName(acc.name);
                  setAccType(acc.type);
                  setAccCurrency(acc.currency);
                  setAccBalance(String(acc.balance));
                }}
                className="min-w-[132px] shrink-0 rounded-2xl border border-white/10 bg-black/25 p-2.5 text-left active:scale-[0.98]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: acc.color }} />
                    {acc.name}
                  </span>
                  <Pencil className="h-3 w-3 text-zinc-500" />
                </div>
                <div className="mt-1.5 text-sm font-bold tabular-nums text-white">
                  {hide ? '••••' : formatMoney(acc.balance, acc.currency)}
                </div>
                {acc.currency !== 'RUB' && (
                  <div className="text-[10px] tabular-nums text-zinc-400">
                    ≈ {mask(formatMoney(rubEq, 'RUB'))}
                  </div>
                )}
              </button>
            );
          })}
          <button
            onClick={() => {
              setAccModal({ mode: 'new' });
              setAccName('');
              setAccType('card');
              setAccCurrency('RUB');
              setAccBalance('0');
            }}
            className="flex min-w-[88px] shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-2.5 text-xs text-zinc-400 active:scale-95"
          >
            <Plus className="mb-1 h-4 w-4" />
            Счёт
          </button>
        </div>

        {/* Monthly Income Goal Bar */}
        <button
          onClick={() => {
            setIncomeGoalVal(String(incomeGoal));
            setIncomeGoalModal(true);
          }}
          className="mt-3 block w-full rounded-2xl border border-white/10 bg-black/25 p-2.5 text-left"
        >
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Цель дохода ({formatMonthTitle(selectedMonth)})</span>
            <span className="font-semibold tabular-nums text-emerald-300">
              {mask(formatMoney(totalIncome))} / {mask(formatMoney(incomeGoal))} ({incomePct}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all"
              style={{ width: `${incomePct}%` }}
            />
          </div>
        </button>
      </div>

      {/* Month & Scope Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="glass-card flex items-center gap-1 rounded-xl p-1">
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            className="rounded-lg p-1.5 text-zinc-400 active:bg-white/10"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[116px] text-center text-xs font-semibold text-zinc-100">
            {formatMonthTitle(selectedMonth)}
          </span>
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            className="rounded-lg p-1.5 text-zinc-400 active:bg-white/10"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="glass-card flex rounded-xl p-1 text-xs">
          {(['all', 'personal', 'work'] as const).map((sc) => (
            <button
              key={sc}
              onClick={() => setScopeFilter(sc)}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                scopeFilter === sc ? 'bg-indigo-500 text-white' : 'text-zinc-400'
              }`}
            >
              {sc === 'all' ? 'Все' : sc === 'personal' ? 'Личные' : 'Рабочие'}
            </button>
          ))}
        </div>
      </div>

      {/* Monthly KPI Summary + Burn Rate */}
      <div className="grid grid-cols-3 gap-2">
        <div className="glass-card rounded-2xl p-3">
          <div className="text-[11px] text-zinc-400">Доходы</div>
          <div className="mt-1 text-sm font-bold tabular-nums text-emerald-400">
            +{mask(formatMoney(totalIncome))}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-3">
          <div className="text-[11px] text-zinc-400">Расходы</div>
          <div className="mt-1 text-sm font-bold tabular-nums text-rose-400">
            −{mask(formatMoney(totalExpense))}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-3">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Итог</span>
            {savingsRate !== null && (
              <span className={savingsRate >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {savingsRate}%
              </span>
            )}
          </div>
          <div
            className={`mt-1 text-sm font-bold tabular-nums ${
              netCashflow >= 0 ? 'text-zinc-100' : 'text-rose-400'
            }`}
          >
            {mask(`${netCashflow > 0 ? '+' : ''}${formatMoney(netCashflow)}`)}
          </div>
        </div>
      </div>

      {/* Burn Rate & Safe-to-Spend */}
      <div className="glass-card grid grid-cols-3 gap-2 rounded-2xl p-3 text-center">
        <div>
          <div className="text-[10px] text-zinc-400">Траты / день</div>
          <div className="mt-0.5 text-xs font-bold tabular-nums text-white">
            {mask(formatMoney(burnStats.avgDaily))}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-zinc-400">Прогноз месяца</div>
          <div className="mt-0.5 text-xs font-bold tabular-nums text-amber-300">
            {mask(formatMoney(burnStats.projected))}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-zinc-400">Лимит / день</div>
          <div
            className={`mt-0.5 text-xs font-bold tabular-nums ${
              burnStats.safeDaily !== null && burnStats.safeDaily < 0
                ? 'text-rose-400'
                : 'text-emerald-400'
            }`}
          >
            {burnStats.safeDaily !== null ? mask(formatMoney(burnStats.safeDaily)) : '—'}
          </div>
        </div>
      </div>

      {/* Smart Insights */}
      {smartInsights.length > 0 && (
        <div className="glass-card space-y-1.5 rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" /> Инсайты месяца
          </div>
          {smartInsights.map((ins, i) => (
            <div key={i} className="text-[11px] text-zinc-300">
              • {ins}
            </div>
          ))}
        </div>
      )}

      {/* Category Breakdown Donut & Budgets */}
      <div className="glass-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Куда уходят деньги</h3>
          {selectedCategorySlice ? (
            <button
              onClick={() => setSelectedCategorySlice(null)}
              className="text-xs font-medium text-indigo-300"
            >
              Сбросить фильтр
            </button>
          ) : (
            <span className="text-[11px] text-zinc-400">Тап по строке меняет лимит</span>
          )}
        </div>

        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <DonutChart
            slices={donutSlices}
            centerLabel="Траты"
            centerValue={mask(formatMoney(totalExpense))}
            onSelectSlice={setSelectedCategorySlice}
          />
          <div className="w-full flex-1 space-y-2.5">
            {expenseByCategory.map(({ category, spent, deltaPct }) => {
              const budget = category.monthlyBudget;
              const pct = budget ? Math.round((spent / budget) * 100) : null;
              const isOver = pct !== null && pct > 100;
              const isWarn = pct !== null && pct >= 80 && pct <= 100;
              return (
                <button
                  key={category.id}
                  onClick={() => {
                    setBudgetCat(category);
                    setBudgetValue(budget ? String(budget) : '');
                  }}
                  className={`block w-full rounded-xl p-1 text-left transition ${
                    selectedCategorySlice === category.id ? 'bg-white/[0.06]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-zinc-200">
                      <span>{category.emoji}</span>
                      <span>{category.name}</span>
                      {category.scope === 'work' && (
                        <span className="rounded bg-indigo-500/20 px-1 py-0.5 text-[9px] text-indigo-300">
                          раб
                        </span>
                      )}
                      {deltaPct !== null && spent > 0 && (
                        <span
                          className={`text-[9px] ${
                            deltaPct > 15 ? 'text-rose-400' : deltaPct < -15 ? 'text-emerald-400' : 'text-zinc-500'
                          }`}
                        >
                          {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums">
                      <span className={isOver ? 'font-semibold text-rose-400' : 'text-zinc-200'}>
                        {mask(formatMoney(spent))}
                      </span>
                      {budget ? (
                        <span className="text-zinc-500"> / {mask(formatMoney(budget))}</span>
                      ) : (
                        <span className="text-zinc-600"> · без лимита</span>
                      )}
                    </span>
                  </div>
                  {budget && (
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, pct || 0)}%`,
                          backgroundColor: isOver ? '#fb7185' : isWarn ? '#facc15' : category.color,
                        }}
                      />
                    </div>
                  )}
                  {isOver && budget && (
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-rose-400">
                      <Flame className="h-3 w-3" /> Дыра: +{formatMoney(spent - budget)} ({pct}%)
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 6-Month Cashflow Chart */}
      <div className="glass-card rounded-3xl p-4">
        <h3 className="mb-2.5 text-sm font-bold text-white">Динамика за 6 месяцев</h3>
        <GroupedBarChart data={sixMonthData} />
      </div>

      {/* Recurring Payments / Subscriptions */}
      <div className="glass-card rounded-3xl p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Repeat className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-bold text-white">Подписки и регулярки</h3>
          </div>
          <div className="flex items-center gap-2">
            {recurringMonthlyRub > 0 && (
              <span className="text-xs font-semibold tabular-nums text-zinc-400">
                {mask(formatMoney(recurringMonthlyRub))}/мес
              </span>
            )}
            <button
              onClick={() => setRecModalOpen(true)}
              className="rounded-xl bg-white/5 px-2.5 py-1 text-xs font-semibold text-indigo-300"
            >
              + Добавить
            </button>
          </div>
        </div>

        {recurringList.length === 0 ? (
          <div className="py-2 text-xs text-zinc-500">
            Добавь сюда зал, ИИ-подписки, связь или прокси — списывай в 1 тап.
          </div>
        ) : (
          <div className="space-y-2">
            {recurringList.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-2xl border border-white/5 bg-black/25 px-3 py-2"
              >
                <div className="flex items-center gap-2.5">
                  <span>{r.emoji}</span>
                  <div>
                    <div className="text-xs font-semibold text-white">{r.name}</div>
                    <div className="text-[10px] text-zinc-400">
                      {mask(formatMoney(r.amount, r.currency))} · {r.dayOfMonth}-го числа
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleExecuteRecurring(r)}
                    className="rounded-xl bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 active:scale-95"
                  >
                    Провести
                  </button>
                  <button
                    onClick={() =>
                      onChangeFinance({
                        ...finance,
                        recurring: recurringList.filter((x) => x.id !== r.id),
                      })
                    }
                    className="rounded-lg p-1 text-zinc-600 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Savings Goals */}
      <div className="glass-card rounded-3xl p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PiggyBank className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">Копилки и цели</h3>
          </div>
          <button
            onClick={() => setGoalModalOpen(true)}
            className="rounded-xl bg-white/5 px-2.5 py-1 text-xs font-semibold text-emerald-300"
          >
            + Цель
          </button>
        </div>

        {goalsList.length === 0 ? (
          <div className="py-2 text-xs text-zinc-500">
            Например: подушка безопасности, новый iPhone или апгрейд ПК.
          </div>
        ) : (
          <div className="space-y-2.5">
            {goalsList.map((g) => {
              const pct = g.targetRub > 0 ? Math.min(100, Math.round((g.currentRub / g.targetRub) * 100)) : 0;
              return (
                <div key={g.id} className="rounded-2xl border border-white/5 bg-black/25 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      {g.emoji} {g.name}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setTopUpGoal(g);
                          setTopUpAmount('');
                        }}
                        className="rounded-lg bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
                      >
                        + Пополнить
                      </button>
                      <button
                        onClick={() =>
                          onChangeFinance({
                            ...finance,
                            goals: goalsList.filter((x) => x.id !== g.id),
                          })
                        }
                        className="text-zinc-600 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-zinc-400">
                    <span>{mask(formatMoney(g.currentRub))}</span>
                    <span>
                      {mask(formatMoney(g.targetRub))} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: g.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Transactions History */}
      <div className="glass-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Операции</h3>
          <div className="relative max-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск..."
              className="w-full rounded-xl border border-white/10 bg-black/30 py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {groupedByDate.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-500">
            Нет операций. Нажми «+», чтобы добавить первую запись.
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map((grp) => (
              <div key={grp.date}>
                <div className="mb-1.5 text-[11px] font-medium text-zinc-500">{grp.date}</div>
                <div className="divide-y divide-white/5 rounded-2xl border border-white/5 bg-black/20">
                  {grp.items.map((tx) => {
                    const cat = finance.categories.find((c) => c.id === tx.categoryId);
                    const acc = finance.accounts.find((a) => a.id === tx.accountId);
                    const toAcc = finance.accounts.find((a) => a.id === tx.toAccountId);
                    return (
                      <div key={tx.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <button
                          onClick={() => openEditTx(tx)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5 text-sm">
                            {tx.type === 'transfer' ? '🔁' : cat?.emoji || '💳'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-zinc-100">
                              {tx.type === 'transfer'
                                ? `${acc?.name || '?'} → ${toAcc?.name || '?'}`
                                : cat?.name || 'Операция'}
                            </div>
                            <div className="truncate text-[11px] text-zinc-500">
                              {acc?.name}
                              {tx.note ? ` · ${tx.note}` : ''}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-2">
                          <div className="text-right">
                            <div
                              className={`text-xs font-semibold tabular-nums ${
                                tx.type === 'income'
                                  ? 'text-emerald-400'
                                  : tx.type === 'expense'
                                    ? 'text-zinc-100'
                                    : 'text-sky-400'
                              }`}
                            >
                              {hide
                                ? '••••'
                                : `${tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''}${formatMoney(
                                    tx.amount,
                                    tx.currency
                                  )}`}
                            </div>
                            {tx.currency !== 'RUB' && !hide && (
                              <div className="text-[10px] tabular-nums text-zinc-500">
                                ≈ {formatMoney(tx.amountRub)}
                              </div>
                            )}
                          </div>
                          <button
                            onClick={() => handleDeleteTx(tx)}
                            className="rounded-lg p-1 text-zinc-600 hover:text-rose-400"
                            aria-label="Удалить"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Floating Add Button */}
      <button
        onClick={() => openNewTx('expense')}
        className="fixed bottom-24 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-emerald-500 text-white shadow-xl shadow-indigo-500/35 active:scale-95"
        aria-label="Добавить операцию"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Add/Edit Transaction Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleSaveTx}
            className="safe-bottom max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingTxId ? 'Редактировать операцию' : 'Новая операция'}
              </h3>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="rounded-full bg-white/5 p-1.5 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl bg-black/35 p-1 text-xs">
              {(['expense', 'income', 'transfer'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTxType(t);
                    if (t !== 'transfer') {
                      const first = finance.categories.find((c) => c.type === t);
                      if (first) {
                        setTxCategoryId(first.id);
                        setTxScope(first.scope);
                      }
                    }
                  }}
                  className={`rounded-lg py-2 font-semibold ${
                    txType === t ? 'bg-indigo-500 text-white' : 'text-zinc-400'
                  }`}
                >
                  {t === 'expense' ? 'Расход' : t === 'income' ? 'Доход' : 'Перевод'}
                </button>
              ))}
            </div>

            {/* Amount with safe inline math + quick chips */}
            <div className="mb-3">
              <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                <span>Сумма ({srcAccObj?.currency || 'RUB'}) · можно писать 450+180</span>
                {/[+-]/.test(txAmount.slice(1)) && (
                  <span className="font-semibold text-indigo-300">= {evalSimpleMath(txAmount)}</span>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                required
                autoFocus
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-3 text-2xl font-bold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
              />
              <div className="mt-1.5 flex gap-1.5">
                {[100, 500, 1000, 5000].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setTxAmount(String(evalSimpleMath(txAmount) + chip))}
                    className="flex-1 rounded-lg bg-white/5 py-1 text-[11px] font-medium tabular-nums text-zinc-300 active:bg-white/10"
                  >
                    +{chip}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  {txType === 'transfer' ? 'Откуда' : 'Счёт'}
                </label>
                <select
                  value={txAccountId}
                  onChange={(e) => setTxAccountId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white focus:outline-none"
                >
                  {finance.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>
              {txType === 'transfer' ? (
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Куда</label>
                  <select
                    value={txToAccountId}
                    onChange={(e) => setTxToAccountId(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white focus:outline-none"
                  >
                    {finance.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Контур</label>
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/40 p-1 text-xs">
                    {(['personal', 'work'] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setTxScope(sc)}
                        className={`rounded-lg py-1 ${
                          txScope === sc ? 'bg-white/15 text-white' : 'text-zinc-400'
                        }`}
                      >
                        {sc === 'personal' ? 'Личное' : 'Работа'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {txType === 'transfer' &&
              srcAccObj &&
              dstAccObj &&
              srcAccObj.currency !== dstAccObj.currency && (
                <div className="mb-3">
                  <label className="mb-1 flex items-center gap-1 text-[11px] text-zinc-400">
                    <ArrowLeftRight className="h-3 w-3" /> Зачислить на {dstAccObj.name} ({dstAccObj.currency})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={txToAmount}
                    onChange={(e) => setTxToAmount(e.target.value)}
                    placeholder={`Сумма в ${dstAccObj.currency}`}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm tabular-nums text-white focus:outline-none"
                  />
                </div>
              )}

            {txType !== 'transfer' && (
              <div className="mb-3">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Категория</span>
                  <button
                    type="button"
                    onClick={() => setNewCatOpen((v) => !v)}
                    className="text-indigo-300"
                  >
                    {newCatOpen ? 'Отмена' : '+ Категория'}
                  </button>
                </div>

                {newCatOpen && (
                  <div className="mb-2 flex items-center gap-1.5 rounded-xl border border-indigo-400/25 bg-indigo-500/10 p-2">
                    <select
                      value={newCatEmoji}
                      onChange={(e) => setNewCatEmoji(e.target.value)}
                      className="rounded-lg bg-black/40 px-1.5 py-1 text-sm"
                    >
                      {EMOJI_CHOICES.map((em) => (
                        <option key={em} value={em}>
                          {em}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Название..."
                      className="flex-1 rounded-lg bg-black/40 px-2 py-1 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCategory}
                      className="rounded-lg bg-indigo-500 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Ок
                    </button>
                  </div>
                )}

                <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                  {activeCategories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setTxCategoryId(c.id);
                        setTxScope(c.scope);
                      }}
                      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                        txCategoryId === c.id
                          ? 'border-indigo-400 bg-indigo-500/20 text-white'
                          : 'border-white/10 bg-black/30 text-zinc-300'
                      }`}
                    >
                      <span>{c.emoji}</span>
                      <span className="truncate">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-4 grid grid-cols-2 gap-2">
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white focus:outline-none"
              />
              <input
                type="text"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder="Комментарий..."
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-500 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 active:scale-[0.99]"
            >
              {editingTxId ? 'Сохранить изменения' : 'Добавить'}
            </button>
          </form>
        </div>
      )}

      {/* Account Modal */}
      {accModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleSaveAccount}
            className="safe-bottom w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-white">
                <Wallet className="h-4 w-4 text-indigo-400" />
                {accModal.mode === 'new' ? 'Новый счёт' : 'Сверка / настройка счёта'}
              </h3>
              <button
                type="button"
                onClick={() => setAccModal(null)}
                className="rounded-full bg-white/5 p-1.5 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Название</label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Тип</label>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as 'card' | 'cash' | 'crypto')}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="card">Карта</option>
                    <option value="cash">Наличные</option>
                    <option value="crypto">Крипта</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Валюта</label>
                  <select
                    value={accCurrency}
                    onChange={(e) => setAccCurrency(e.target.value as Currency)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="RUB">RUB ₽</option>
                    <option value="USDT">USDT</option>
                    <option value="USD">USD $</option>
                    <option value="TON">TON</option>
                    <option value="BTC">BTC</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Текущий баланс</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={accBalance}
                  onChange={(e) => setAccBalance(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-lg font-bold tabular-nums text-white"
                />
              </div>
              <div className="flex gap-2">
                {accModal.mode === 'edit' && accModal.account && finance.accounts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(accModal.account!.id)}
                    className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-300"
                  >
                    Удалить
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-indigo-500 py-2.5 text-sm font-semibold text-white"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Budget Modal */}
      {budgetCat && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleSaveBudget}
            className="safe-bottom w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Лимит: {budgetCat.emoji} {budgetCat.name}
              </h3>
              <button
                type="button"
                onClick={() => setBudgetCat(null)}
                className="rounded-full bg-white/5 p-1.5 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="number"
              inputMode="numeric"
              value={budgetValue}
              onChange={(e) => setBudgetValue(e.target.value)}
              placeholder="Месячный лимит в ₽ (0 = убрать)"
              className="mb-3 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-base font-semibold tabular-nums text-white"
            />
            <button type="submit" className="w-full rounded-xl bg-indigo-500 py-2.5 text-sm font-semibold text-white">
              Обновить лимит
            </button>
          </form>
        </div>
      )}

      {/* Income Goal Modal */}
      {incomeGoalModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = Math.max(1000, parseInt(incomeGoalVal, 10) || 100000);
              onChangeSettings({ ...settings, monthlyIncomeGoal: val });
              setIncomeGoalModal(false);
            }}
            className="safe-bottom w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Цель дохода в месяц (₽)</h3>
              <button
                type="button"
                onClick={() => setIncomeGoalModal(false)}
                className="rounded-full bg-white/5 p-1.5 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="number"
              inputMode="numeric"
              value={incomeGoalVal}
              onChange={(e) => setIncomeGoalVal(e.target.value)}
              className="mb-3 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-lg font-bold tabular-nums text-white"
            />
            <button type="submit" className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-black">
              Сохранить цель
            </button>
          </form>
        </div>
      )}

      {/* Add Recurring Payment Modal */}
      {recModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleAddRecurring}
            className="safe-bottom w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Новая подписка / регулярка</h3>
              <button
                type="button"
                onClick={() => setRecModalOpen(false)}
                className="rounded-full bg-white/5 p-1.5 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={recName}
              onChange={(e) => setRecName(e.target.value)}
              placeholder="Название (напр. Абонемент в зал)"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                inputMode="decimal"
                required
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                placeholder="Сумма"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm font-bold tabular-nums text-white"
              />
              <input
                type="number"
                inputMode="numeric"
                value={recDay}
                onChange={(e) => setRecDay(e.target.value)}
                placeholder="День (1-31)"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={recAccountId}
                onChange={(e) => setRecAccountId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-xs text-white"
              >
                {finance.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                value={recCategoryId}
                onChange={(e) => setRecCategoryId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-xs text-white"
              >
                {finance.categories
                  .filter((c) => c.type === 'expense')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <button type="submit" className="w-full rounded-xl bg-indigo-500 py-2.5 text-sm font-semibold text-white">
              Добавить
            </button>
          </form>
        </div>
      )}

      {/* Add Goal Modal */}
      {goalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleAddGoal}
            className="safe-bottom w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Новая копилка / цель</h3>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="rounded-full bg-white/5 p-1.5 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <select
                value={goalEmoji}
                onChange={(e) => setGoalEmoji(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-base"
              >
                {EMOJI_CHOICES.map((em) => (
                  <option key={em} value={em}>
                    {em}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                placeholder="Название (напр. Подушка)"
                className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
            <input
              type="number"
              inputMode="numeric"
              required
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              placeholder="Целевая сумма в ₽"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-base font-bold tabular-nums text-white"
            />
            <button type="submit" className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-black">
              Создать цель
            </button>
          </form>
        </div>
      )}

      {/* Top Up Goal Modal */}
      {topUpGoal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleTopUpGoal}
            className="safe-bottom w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Пополнить: {topUpGoal.emoji} {topUpGoal.name}
              </h3>
              <button
                type="button"
                onClick={() => setTopUpGoal(null)}
                className="rounded-full bg-white/5 p-1.5 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="number"
              inputMode="numeric"
              required
              autoFocus
              value={topUpAmount}
              onChange={(e) => setTopUpAmount(e.target.value)}
              placeholder="Сумма в ₽"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-lg font-bold tabular-nums text-white"
            />
            <button type="submit" className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-black">
              Добавить в копилку
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
