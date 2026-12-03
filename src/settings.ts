export type DashboardSettings = {
  accentColor: string;
  backgroundColor: string;
  capacityPoints: number;
  estimateMinPoints: number;
  estimateMaxPoints: number;
  ticketTwoStarts: number;
  ticketThreeStarts: number;
  ticketFourStarts: number;
  sessionPointAfter: number;
  sessionGoal: number;
  renewalDays: number;
  expandPortfolios: boolean;
};

export const defaultSettings: DashboardSettings = {
  accentColor: "#6f46a6",
  backgroundColor: "#f7f6f8",
  capacityPoints: 10,
  estimateMinPoints: 3,
  estimateMaxPoints: 6,
  ticketTwoStarts: 10,
  ticketThreeStarts: 20,
  ticketFourStarts: 31,
  sessionPointAfter: 50,
  sessionGoal: 80,
  renewalDays: 90,
  expandPortfolios: false,
};

export function validSettings(settings: DashboardSettings): boolean {
  const integerInRange = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;
  return /^#[0-9a-f]{6}$/i.test(settings.accentColor)
    && /^#[0-9a-f]{6}$/i.test(settings.backgroundColor)
    && integerInRange(settings.capacityPoints, 1, 100)
    && integerInRange(settings.estimateMinPoints, 1, 100)
    && integerInRange(settings.estimateMaxPoints, settings.estimateMinPoints, 100)
    && integerInRange(settings.ticketTwoStarts, 2, 9998)
    && integerInRange(settings.ticketThreeStarts, settings.ticketTwoStarts + 1, 9999)
    && integerInRange(settings.ticketFourStarts, settings.ticketThreeStarts + 1, 10000)
    && integerInRange(settings.sessionPointAfter, 0, 100)
    && integerInRange(settings.sessionGoal, 1, 100)
    && integerInRange(settings.renewalDays, 1, 365)
    && typeof settings.expandPortfolios === "boolean";
}

export function loadSettings(key: string): DashboardSettings {
  const stored = storage.getItem(key);
  try {
    const settings = { ...defaultSettings, ...(stored ? JSON.parse(stored) : {}) };
    if (!validSettings(settings)) throw new Error("Invalid settings.");
    return settings;
  } catch {
    throw new Error("Stored dashboard settings are invalid.");
  }
}
import { storage } from "./storage";
