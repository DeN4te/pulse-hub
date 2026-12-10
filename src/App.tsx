import { useEffect, useState } from 'react';
import { Dumbbell, LayoutDashboard, Scale, Settings, Wallet } from 'lucide-react';
import {
  AppBackupPayload,
  AppSettings,
  BodyEntry,
  FinanceState,
  ProgramWeek,
  ProgramsDatabase,
  TransactionType,
  WorkoutLog,
} from './types';
import {
  DEFAULT_FINANCE,
  DEFAULT_SETTINGS,
  loadAllState,
  restoreFullBackup,
  saveBodyEntries,
  saveCustomWeeks,
  saveFinance,
  saveProgramDb,
  saveSettings,
  saveWorkoutLogs,
} from './lib/db';
import { hapticTap } from './lib/haptics';
import { DashboardTab } from './components/DashboardTab';
import { FinanceTab } from './components/FinanceTab';
import { WorkoutTab } from './components/WorkoutTab';
import { BodyTab } from './components/BodyTab';
import { SettingsModal } from './components/SettingsModal';

type TabId = 'dashboard' | 'finance' | 'workout' | 'body';

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickFinanceSignal, setQuickFinanceSignal] = useState<{
    type: TransactionType;
    seq: number;
  } | null>(null);

  const [finance, setFinance] = useState<FinanceState>(DEFAULT_FINANCE);
  const [workoutLogs, setWorkoutLogs] = useState<Record<string, WorkoutLog>>({});
  const [customWeeks, setCustomWeeks] = useState<ProgramWeek[]>([]);
  const [bodyEntries, setBodyEntries] = useState<Record<string, BodyEntry>>({});
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [programDb, setProgramDb] = useState<ProgramsDatabase | null>(null);

  useEffect(() => {
    let alive = true;
    loadAllState().then((state) => {
      if (!alive) return;
      setFinance(state.finance);
      setWorkoutLogs(state.workoutLogs);
      setCustomWeeks(state.customWeeks);
      setProgramDb(state.programDb);
      setBodyEntries(state.bodyEntries);
      setSettings(state.settings);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const updateFinance = (next: FinanceState) => {
    setFinance(next);
    saveFinance(next);
  };

  const updateLogs = (next: Record<string, WorkoutLog>) => {
    setWorkoutLogs(next);
    saveWorkoutLogs(next);
  };

  const updateCustomWeeks = (next: ProgramWeek[]) => {
    setCustomWeeks(next);
    saveCustomWeeks(next);
  };

  const updateProgramDb = (next: ProgramsDatabase) => {
    setProgramDb(next);
    saveProgramDb(next);
    if (next.defaultActiveWeekId) {
      const hasCurrent = next.weeks.some((w) => w.id === settings.activeWeekId);
      if (!hasCurrent) {
        updateSettings({
          ...settings,
          activeWeekId: next.defaultActiveWeekId,
          activeDayNumber: 1,
        });
      }
    }
  };

  const updateBodyEntries = (next: Record<string, BodyEntry>) => {
    setBodyEntries(next);
    saveBodyEntries(next);
  };

  const updateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleRestore = async (payload: AppBackupPayload) => {
    const restored = await restoreFullBackup(payload);
    setFinance(restored.finance);
    setWorkoutLogs(restored.workoutLogs);
    setCustomWeeks(restored.customWeeks);
    setProgramDb(restored.programDb);
    setBodyEntries(restored.bodyEntries);
    setSettings(restored.settings);
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06070d] text-sm text-zinc-400">
        Загрузка Pulse...
      </div>
    );
  }

  return (
    <div className="min-h-screen text-zinc-100">
      {/* Top Sticky Header */}
      <header className="safe-top sticky top-0 z-30 border-b border-white/[0.06] bg-[#06070d]/80 px-4 pb-2.5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <button
            onClick={() => {
              hapticTap();
              setActiveTab('dashboard');
            }}
            className="flex items-center gap-2.5"
          >
            <img
              src="./icon-192.png?v=3"
              alt="Pulse"
              className="h-8 w-8 rounded-xl border border-white/10 object-cover shadow-sm"
            />
            <span className="text-base font-extrabold tracking-tight text-white">Pulse</span>
          </button>

          <button
            onClick={() => {
              hapticTap();
              setSettingsOpen(true);
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 active:scale-95"
            aria-label="Настройки"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-xl px-3.5 pt-4">
        {activeTab === 'dashboard' && (
          <DashboardTab
            finance={finance}
            programDb={programDb}
            customWeeks={customWeeks}
            workoutLogs={workoutLogs}
            bodyEntries={bodyEntries}
            settings={settings}
            onChangeSettings={updateSettings}
            onNavigateTab={(t) => setActiveTab(t)}
            onQuickFinance={(type) => {
              setActiveTab('finance');
              setQuickFinanceSignal({ type, seq: Date.now() });
            }}
          />
        )}
        {activeTab === 'finance' && (
          <FinanceTab
            finance={finance}
            settings={settings}
            quickOpenSignal={quickFinanceSignal}
            onChangeFinance={updateFinance}
            onChangeSettings={updateSettings}
          />
        )}
        {activeTab === 'workout' && (
          <WorkoutTab
            programDb={programDb}
            customWeeks={customWeeks}
            workoutLogs={workoutLogs}
            settings={settings}
            onChangeLogs={updateLogs}
            onChangeCustomWeeks={updateCustomWeeks}
            onImportProgramDb={updateProgramDb}
            onChangeSettings={updateSettings}
          />
        )}
        {activeTab === 'body' && (
          <BodyTab
            entries={bodyEntries}
            settings={settings}
            onChangeEntries={updateBodyEntries}
            onChangeSettings={updateSettings}
          />
        )}
      </main>

      {/* Floating Glassmorphic Bottom Dock */}
      <nav className="safe-bottom fixed bottom-0 left-0 right-0 z-30 px-3 pt-1">
        <div className="mx-auto grid max-w-xl grid-cols-4 gap-1 rounded-3xl border border-white/10 bg-[#0d0f1a]/90 p-1.5 shadow-2xl backdrop-blur-2xl">
          {(
            [
              ['dashboard', 'Сегодня', LayoutDashboard],
              ['finance', 'Финансы', Wallet],
              ['workout', 'Зал', Dumbbell],
              ['body', 'Вес', Scale],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => {
                  hapticTap();
                  setActiveTab(id);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-2 transition ${
                  active
                    ? 'bg-indigo-500/20 text-indigo-300 shadow-inner'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'scale-110 text-indigo-300' : ''} transition-transform`} />
                <span className="text-[10.5px] font-semibold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        finance={finance}
        workoutLogs={workoutLogs}
        customWeeks={customWeeks}
        programDb={programDb}
        bodyEntries={bodyEntries}
        settings={settings}
        onChangeSettings={updateSettings}
        onImportProgramDb={updateProgramDb}
        onRestoreBackup={handleRestore}
      />
    </div>
  );
}

export default App;
