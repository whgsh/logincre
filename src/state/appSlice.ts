import { createAsyncThunk, createSlice, PayloadAction } from "@reduxjs/toolkit";
import { RootState } from "./store";

declare type ThemeMode = 'light' | 'dark';

interface IAppState {
  themeMode: ThemeMode;
} 

const initialState: IAppState = {
  themeMode: 'light'
}

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {
    themeModeChanged: (state, action: PayloadAction<ThemeMode>) => {
      state.themeMode = action.payload;
    }
  }
});

export const { themeModeChanged } = appSlice.actions;

function clampNumber(value: any, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function clampSettings(settings: any): Record<string, any> {
  const updates: Record<string, any> = {};
  const retention = clampNumber(settings.fsrsDesiredRetention, 0.7, 0.99, 0.9);
  if (retention !== settings.fsrsDesiredRetention) updates.fsrsDesiredRetention = retention;

  const budget = clampNumber(settings.dailyReviewBudgetMinutes, 1, 24 * 60, 30);
  if (budget !== settings.dailyReviewBudgetMinutes) updates.dailyReviewBudgetMinutes = budget;

  const validQueueModes = ["balanced", "memory-first", "reading-first"];
  if (!validQueueModes.includes(settings.queueMode)) updates.queueMode = "balanced";

  return updates;
}

export const handleSettingsChanged = createAsyncThunk<void, { old: any, new: any }, { state: RootState }>(
  'app/handleSettingsChanged', 
  async (settings, { getState, dispatch }) => {
    const clamped = clampSettings(settings.new);
    if (Object.keys(clamped).length > 0) {
      logseq.updateSettings(clamped);
      return;
    }
    if (settings.old.subsetQueries != settings.new.subsetQueries) {
      //@ts-ignore
      //dispatch(getUserRefs());
    }
  }
);

export default appSlice.reducer;
