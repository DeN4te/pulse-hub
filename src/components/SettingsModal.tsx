import React, { useState } from 'react';
import { CloudDownload, CloudUpload, Download, Smartphone, Upload, X } from 'lucide-react';
import {
  AppBackupPayload,
  AppSettings,
  BodyEntry,
  FinanceState,
  ProgramWeek,
  ProgramsDatabase,
  WorkoutLog,
} from '../types';
import { pullBackupFromGist, pushBackupToGist } from '../lib/gistSync';

interface Props {
  open: boolean;
  onClose: () => void;
  finance: FinanceState;
  workoutLogs: Record<string, WorkoutLog>;
  customWeeks: ProgramWeek[];
  programDb: ProgramsDatabase | null;
  bodyEntries: Record<string, BodyEntry>;
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  onImportProgramDb: (db: ProgramsDatabase) => void;
  onRestoreBackup: (payload: AppBackupPayload) => Promise<void>;
}

export const SettingsModal: React.FC<Props> = ({
  open,
  onClose,
  finance,
  workoutLogs,
  customWeeks,
  programDb,
  bodyEntries,
  settings,
  onChangeSettings,
  onImportProgramDb,
  onRestoreBackup,
}) => {
  const [usdtRate, setUsdtRate] = useState(String(settings.ratesToRub.USDT));
  const [tonRate, setTonRate] = useState(String(settings.ratesToRub.TON));
  const [btcRate, setBtcRate] = useState(String(settings.ratesToRub.BTC));
  const [incomeGoal, setIncomeGoal] = useState(String(settings.monthlyIncomeGoal ?? 100000));
  const [targetWeight, setTargetWeight] = useState(String(settings.bodyGoals.targetWeightKg));
  const [targetCal, setTargetCal] = useState(String(settings.bodyGoals.targetCalories));
  const [targetSteps, setTargetSteps] = useState(String(settings.bodyGoals.targetSteps));
  const [gistToken, setGistToken] = useState(settings.gistToken);
  const [gistId, setGistId] = useState(settings.gistId);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  function buildPayload(): AppBackupPayload {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      finance,
      workoutLogs,
      customWeeks,
      programDb,
      bodyEntries,
      settings,
    };
  }

  function handleSavePrefs(e: React.FormEvent) {
    e.preventDefault();
    const usdt = parseFloat(usdtRate.replace(',', '.')) || settings.ratesToRub.USDT;
    onChangeSettings({
      ...settings,
      ratesToRub: {
        ...settings.ratesToRub,
        USDT: usdt,
        USD: usdt,
        TON: parseFloat(tonRate.replace(',', '.')) || settings.ratesToRub.TON,
        BTC: parseFloat(btcRate.replace(',', '.')) || settings.ratesToRub.BTC,
      },
      monthlyIncomeGoal: parseInt(incomeGoal, 10) || 100000,
      bodyGoals: {
        ...settings.bodyGoals,
        targetWeightKg: parseFloat(targetWeight.replace(',', '.')) || settings.bodyGoals.targetWeightKg,
        targetCalories: parseInt(targetCal, 10) || settings.bodyGoals.targetCalories,
        targetSteps: parseInt(targetSteps, 10) || settings.bodyGoals.targetSteps,
      },
      gistToken: gistToken.trim(),
      gistId: gistId.trim(),
    });
    setSyncStatus('Настройки сохранены ✓');
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(buildPayload(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppBackupPayload;
      await onRestoreBackup(parsed);
      setSyncStatus('Бэкап восстановлен ✓');
    } catch {
      setSyncStatus('Ошибка: неверный JSON файл');
    } finally {
      e.target.value = '';
    }
  }

  async function handleImportProgramsDb(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ProgramsDatabase;
      if (!parsed || !Array.isArray(parsed.weeks)) throw new Error('invalid');
      onImportProgramDb(parsed);
      setSyncStatus(`База тренировок загружена (${parsed.weeks.length} нед.) ✓`);
    } catch {
      setSyncStatus('Ошибка: выберите файл programs.json');
    } finally {
      e.target.value = '';
    }
  }

  async function handleGistPush() {
    setBusy(true);
    setSyncStatus(null);
    try {
      const res = await pushBackupToGist(gistToken, gistId, buildPayload());
      setGistId(res.gistId);
      onChangeSettings({
        ...settings,
        gistToken: gistToken.trim(),
        gistId: res.gistId,
        lastSyncAt: res.syncedAt,
      });
      setSyncStatus(`Выгружено в Gist (${res.gistId.slice(0, 7)}...) ✓`);
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : 'Ошибка синхронизации');
    } finally {
      setBusy(false);
    }
  }

  async function handleGistPull() {
    setBusy(true);
    setSyncStatus(null);
    try {
      const payload = await pullBackupFromGist(gistToken, gistId);
      await onRestoreBackup(payload);
      setSyncStatus('Загружено из Gist ✓');
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setBusy(false);
    }
  }

  const totalWeeksCount = (programDb?.weeks.length || 0) + customWeeks.length;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
      <div className="safe-bottom max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Настройки и синхронизация</h2>
          <button onClick={onClose} className="rounded-full bg-white/5 p-1.5 text-zinc-400">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Local DB Stats */}
        <div className="mb-4 grid grid-cols-4 gap-1.5 rounded-2xl border border-white/10 bg-black/25 p-2.5 text-center text-[10px]">
          <div>
            <div className="font-bold tabular-nums text-white">{finance.transactions.length}</div>
            <div className="text-zinc-500">Операций</div>
          </div>
          <div>
            <div className="font-bold tabular-nums text-white">{Object.keys(workoutLogs).length}</div>
            <div className="text-zinc-500">Тренировок</div>
          </div>
          <div>
            <div className="font-bold tabular-nums text-white">{Object.keys(bodyEntries).length}</div>
            <div className="text-zinc-500">Замеров</div>
          </div>
          <div>
            <div className="font-bold tabular-nums text-indigo-300">{totalWeeksCount}</div>
            <div className="text-zinc-500">Недель</div>
          </div>
        </div>

        <form onSubmit={handleSavePrefs} className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
            <div className="mb-2 text-xs font-semibold text-zinc-300">Курсы валют и доход</div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-zinc-500">USDT / $</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={usdtRate}
                  onChange={(e) => setUsdtRate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-zinc-500">TON</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={tonRate}
                  onChange={(e) => setTonRate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-zinc-500">BTC</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={btcRate}
                  onChange={(e) => setBtcRate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-zinc-500">Цель дохода / мес (₽)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={incomeGoal}
                  onChange={(e) => setIncomeGoal(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-emerald-300"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
            <div className="mb-2 text-xs font-semibold text-zinc-300">Цели тела и активности</div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-zinc-500">Вес (кг)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={targetWeight}
                  onChange={(e) => setTargetWeight(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-zinc-500">Ккал</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={targetCal}
                  onChange={(e) => setTargetCal(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-zinc-500">Шаги</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={targetSteps}
                  onChange={(e) => setTargetSteps(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-white/10 bg-black/25 p-3.5">
            <div className="text-xs font-semibold text-zinc-300">
              Облачный бэкап (приватный GitHub Gist)
            </div>
            <input
              type="password"
              value={gistToken}
              onChange={(e) => setGistToken(e.target.value)}
              placeholder="GitHub Token (scope: gist)"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
            />
            <input
              type="text"
              value={gistId}
              onChange={(e) => setGistId(e.target.value)}
              placeholder="Gist ID (создастся автоматически при первой выгрузке)"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
            />
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleGistPush}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500/20 py-2 text-xs font-semibold text-indigo-300"
              >
                <CloudUpload className="h-3.5 w-3.5" /> Выгрузить
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleGistPull}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/20 py-2 text-xs font-semibold text-emerald-300"
              >
                <CloudDownload className="h-3.5 w-3.5" /> Загрузить
              </button>
            </div>
          </div>

          <button type="submit" className="w-full rounded-xl bg-indigo-500 py-2.5 text-sm font-semibold text-white">
            Сохранить параметры
          </button>
        </form>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            onClick={handleExportJson}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-semibold text-zinc-200"
          >
            <Download className="h-3.5 w-3.5" /> Экспорт JSON
          </button>
          <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-semibold text-zinc-200">
            <Upload className="h-3.5 w-3.5" /> Импорт бэкапа
            <input type="file" accept=".json,application/json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>

        <label className="mt-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-indigo-400/25 bg-indigo-500/10 py-2.5 text-xs font-semibold text-indigo-200">
          <Upload className="h-3.5 w-3.5" /> Импорт базы тренировок (programs.json)
          <input type="file" accept=".json,application/json" onChange={handleImportProgramsDb} className="hidden" />
        </label>

        {syncStatus && (
          <div className="mt-3 rounded-xl bg-indigo-500/15 px-3 py-2 text-center text-xs text-indigo-200">
            {syncStatus}
          </div>
        )}

        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-[11px] leading-relaxed text-zinc-400">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-zinc-200">
            <Smartphone className="h-3.5 w-3.5 text-indigo-400" /> Как поставить на рабочий стол iPhone
          </div>
          Открой сайт в <b>Safari</b> → нажми кнопку <b>«Поделиться»</b> (квадрат со стрелкой вверх) → выбери{' '}
          <b>«На экран "Домой"»</b>. Приложение появится как отдельная иконка <b>Pulse</b> и будет работать офлайн.
        </div>
      </div>
    </div>
  );
};
