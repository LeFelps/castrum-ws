import { create } from "zustand";

const STORAGE_KEY = "castrum-ws:preferences:v1";

interface PersistedPreferences {
  showHelperTooltips: boolean;
}

function loadPreferences(): PersistedPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { showHelperTooltips: true };
    const parsed = JSON.parse(raw) as Partial<PersistedPreferences>;
    return {
      showHelperTooltips:
        typeof parsed.showHelperTooltips === "boolean"
          ? parsed.showHelperTooltips
          : true,
    };
  } catch {
    return { showHelperTooltips: true };
  }
}

function savePreferences(prefs: PersistedPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

interface PreferencesState extends PersistedPreferences {
  setShowHelperTooltips: (enabled: boolean) => void;
  toggleHelperTooltips: () => void;
}

const initial = loadPreferences();

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  showHelperTooltips: initial.showHelperTooltips,

  setShowHelperTooltips: (enabled) => {
    set({ showHelperTooltips: enabled });
    savePreferences({ showHelperTooltips: enabled });
  },

  toggleHelperTooltips: () => {
    const next = !get().showHelperTooltips;
    set({ showHelperTooltips: next });
    savePreferences({ showHelperTooltips: next });
  },
}));
