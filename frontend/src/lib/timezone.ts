import { create } from 'zustand';

const STORAGE_KEY = 'ui_timezone';

/** Common zones for Indian businesses, plus whatever the browser reports. */
export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'India Standard Time (Asia/Kolkata)' },
  { value: 'Asia/Dubai', label: 'Gulf Standard Time (Asia/Dubai)' },
  { value: 'Asia/Singapore', label: 'Singapore Time (Asia/Singapore)' },
  { value: 'Europe/London', label: 'London (Europe/London)' },
  { value: 'America/New_York', label: 'New York (America/New_York)' },
  { value: 'UTC', label: 'UTC' },
];

function initialTimezone(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return stored;
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

interface TimezoneState {
  timezone: string;
  setTimezone: (timezone: string) => void;
}

export const useTimezone = create<TimezoneState>((set) => ({
  timezone: initialTimezone(),
  setTimezone: (timezone) => {
    try { localStorage.setItem(STORAGE_KEY, timezone); } catch { /* storage unavailable */ }
    set({ timezone });
  },
}));

/** Non-hook accessor used by formatting helpers. */
export function currentTimezone(): string {
  return useTimezone.getState().timezone;
}
