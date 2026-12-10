import { useEffect, useState } from 'react';
import { Dumbbell, Scale, Settings, Wallet } from 'lucide-react';
import {
  AppBackupPayload,
  AppSettings,
  BodyEntry,
  FinanceState,
  ProgramWeek,
  ProgramsDatabase,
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
import { FinanceTab } from './components/FinanceTab';
import { WorkoutTab } from './components/WorkoutTab';
import { BodyTab } from './components/BodyTab';
import { SettingsModal } from './components/SettingsModal';

type TabId = 'finance' | 'workout' | 'body';

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('finance');
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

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
      const hasDefault = next.weeks.some((w) => w.id === settings.activeWeekId);
      if (!hasDefault) {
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
      <div className="flex min-h-screen items-center justify-center bg-[#09090f] text-sm text-zinc-400">
        Загрузка Pulse...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090f] text-zinc-100">
      {/* Top Sticky Header */}
      <header className="safe-top sticky top-0 z-30 border-b border-white/5 bg-[#09090f]/85 px-4 pb-2.5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-400 text-xs font-black text-white shadow-sm">
              P
            </span>
            <span className="text-base font-bold tracking-tight text-white">Pulse</span>
          </div>
          <button
            onClick={() => setSettingsOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 active:scale-95"
            aria-label="Настройки"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-xl px-3.5 pt-4">
        {activeTab === 'finance' && (
          <FinanceTab
            finance={finance}
            settings={settings}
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

      {/* Glassmorphic Bottom Navigation */}
      <nav className="safe-bottom fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#0d0d16]/90 px-4 pt-2 backdrop-blur-xl">
        <div className="mx-auto grid max-w-xl grid-cols-3 gap-2">
          {(
            [
              ['finance', 'Финансы', Wallet],
              ['workout', 'Зал', Dumbbell],
              ['body', 'Вес и форма', Scale],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 transition ${
                  active ? 'text-indigo-400' : 'text-zinc-500'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'scale-110' : ''} transition-transform`} />
                <span className="text-[11px] font-medium">{label}</span>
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
