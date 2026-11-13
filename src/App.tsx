import { useEffect, useState } from "react";
import { useRef } from "react";
import type { CSSProperties } from "react";
import { flushSync } from "react-dom";
import { toPng } from "html-to-image";
import { ChartNoAxesCombined, ChevronDown, Download, ExternalLink, Pencil, Settings, UsersRound } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Session } from "@supabase/supabase-js";
import { authConfigured, supabase } from "./lib/supabase";
import { defaultSettings, loadSettings, validSettings } from "./settings";
import type { DashboardSettings } from "./settings";
import "./App.css";

type Member = {
  id: string;
  name: string;
  role: string;
  state?: string;
  timezone?: string;
  quarterlyHours: Record<string, number>;
};

type AlignmentType = "permanent" | "temporary";

type Customer = {
  id: string;
  name: string;
  image: string;
  memberId: string;
  temperature: number;
  tickets: Record<string, number>;
  renewalDate?: string;
  ticketMonths?: Record<string, number>;
  alignmentType?: AlignmentType;
  coverageForMemberId?: string;
  programs?: string[];
  supportPrograms?: string[];
  backupCoverageTimezone?: string;
  flagged?: boolean;
};

type ActionDialog = "manual-ticket" | "manual-hours" | "add-member" | "add-customer" | "move-customer" | "report-options" | "report" | null;
type ListDialog = "members" | "customers" | null;
type DeleteRequest = { type: "member" | "customer"; id: string } | null;
type ReportScope = "team" | "single" | "several";
type DriveProvider = "google" | "onedrive";
type SessionWithProviderToken = Session & { provider_token?: string };
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type IndividualReport = {
  name: string;
  subject: string;
  body: string;
  html: string;
  emailHtml: string;
  image: string;
};
type ReportSnapshot = {
  subject: string;
  recipientEmail: string;
  body: string;
  html: string;
  emailHtml: string;
  teamImage: string;
  memberImages: { name: string; image: string }[];
  individualReports: IndividualReport[];
};

const now = new Date();
const authenticationRequired = import.meta.env.VITE_AUTH_ENABLED === "true";
const defaultSalesforceUrl = "https://login.salesforce.com/";
function salesforceSignInUrl() {
  try {
    const url = new URL(import.meta.env.VITE_SALESFORCE_SSO_URL || defaultSalesforceUrl);
    return url.protocol === "https:" ? url.href : defaultSalesforceUrl;
  } catch {
    return defaultSalesforceUrl;
  }
}
const salesforceSsoUrl = salesforceSignInUrl();
const currentQuarter = `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
const quarters = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]
  .flatMap((year) => [1, 2, 3, 4].map((q) => `${year}-Q${q}`));
const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const shortMonthNames = monthNames.map((name) => name.slice(0, 3));
function quarterMonths(quarter: string) {
  const match = /^(\d{4})-Q([1-4])$/.exec(quarter);
  if (!match) return [];
  const year = Number(match[1]);
  const firstMonth = (Number(match[2]) - 1) * 3;
  return [0, 1, 2].map((offset) => {
    const month = firstMonth + offset;
    return { key: `${year}-${String(month + 1).padStart(2, "0")}`, label: shortMonthNames[month] };
  });
}
function quarterForMonth(monthKey: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
  return match ? `${match[1]}-Q${Math.ceil(Number(match[2]) / 3)}` : undefined;
}
function parseTicketMonth(value: string, fallbackQuarter: string) {
  const normalized = value.trim();
  if (!normalized) return undefined;
  const yearMonth = /^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?(?:[T\s].*)?$/.exec(normalized);
  if (yearMonth && Number(yearMonth[2]) >= 1 && Number(yearMonth[2]) <= 12) {
    return `${yearMonth[1]}-${String(Number(yearMonth[2])).padStart(2, "0")}`;
  }
  const fallbackYear = /^(\d{4})-Q[1-4]$/.exec(fallbackQuarter)?.[1];
  const monthNumber = /^(0?[1-9]|1[0-2])$/.exec(normalized);
  if (monthNumber && fallbackYear) return `${fallbackYear}-${String(Number(normalized)).padStart(2, "0")}`;
  const namedMonth = /^(?:(\d{4})[\s,./-]+)?([a-z]+)(?:[\s,./-]+(\d{4}))?$/i.exec(normalized);
  if (namedMonth) {
    const monthIndex = monthNames.findIndex((name) => name.toLowerCase() === namedMonth[2].toLowerCase() || name.slice(0, 3).toLowerCase() === namedMonth[2].toLowerCase());
    const year = namedMonth[1] ?? namedMonth[3] ?? fallbackYear;
    if (monthIndex >= 0 && year) return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  }
  const date = new Date(normalized);
  if (!Number.isNaN(date.valueOf())) return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  return undefined;
}
const supportPrograms = [
  "Legacy Gold SLA",
  "Legacy Platinum SLA",
  "Base SLO",
  "Advanced SLO",
  "Platinum SLO",
];
const timeZones = [
  { value: "America/New_York", label: "Eastern Time (ET)" },
  { value: "America/Chicago", label: "Central Time (CT)" },
  { value: "America/Denver", label: "Mountain Time (MT)" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT)" },
  { value: "America/Anchorage", label: "Alaska Time (AKT)" },
  { value: "Pacific/Honolulu", label: "Hawaii Time (HT)" },
];
const usStates = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "Florida", "Georgia",
  "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts",
  "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico",
  "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina",
  "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming",
];
const stateTimezones: Record<string, string> = {
  Alabama: "America/Chicago", Alaska: "America/Anchorage", Arizona: "America/Phoenix", Arkansas: "America/Chicago",
  California: "America/Los_Angeles", Colorado: "America/Denver", Connecticut: "America/New_York", Delaware: "America/New_York",
  Florida: "America/New_York", Georgia: "America/New_York", Hawaii: "Pacific/Honolulu", Idaho: "America/Denver",
  Illinois: "America/Chicago", Indiana: "America/New_York", Iowa: "America/Chicago", Kansas: "America/Chicago",
  Kentucky: "America/New_York", Louisiana: "America/Chicago", Maine: "America/New_York", Maryland: "America/New_York",
  Massachusetts: "America/New_York", Michigan: "America/New_York", Minnesota: "America/Chicago", Mississippi: "America/Chicago",
  Missouri: "America/Chicago", Montana: "America/Denver", Nebraska: "America/Chicago", Nevada: "America/Los_Angeles",
  "New Hampshire": "America/New_York", "New Jersey": "America/New_York", "New Mexico": "America/Denver", "New York": "America/New_York",
  "North Carolina": "America/New_York", "North Dakota": "America/Chicago", Ohio: "America/New_York", Oklahoma: "America/Chicago",
  Oregon: "America/Los_Angeles", Pennsylvania: "America/New_York", "Rhode Island": "America/New_York", "South Carolina": "America/New_York",
  "South Dakota": "America/Chicago", Tennessee: "America/Chicago", Texas: "America/Chicago", Utah: "America/Denver",
  Vermont: "America/New_York", Virginia: "America/New_York", Washington: "America/Los_Angeles", "West Virginia": "America/New_York",
  Wisconsin: "America/Chicago", Wyoming: "America/Denver",
};

function timezoneForMember(member: Member) {
  return member.timezone ?? stateTimezones[member.state ?? ""] ?? "UTC";
}

const timezoneCoordinates: Record<string, [number, number]> = {
  UTC: [0, 0],
  "Africa/Johannesburg": [-26.2, 28.0],
  "America/Anchorage": [61.2, -149.9],
  "America/Los_Angeles": [34.1, -118.2],
  "America/Denver": [39.7, -105.0],
  "America/Chicago": [41.9, -87.6],
  "America/New_York": [40.7, -74.0],
  "America/Toronto": [43.7, -79.4],
  "America/Sao_Paulo": [-23.6, -46.6],
  "America/Phoenix": [33.4, -112.1],
  "Europe/London": [51.5, -0.1],
  "Europe/Paris": [48.9, 2.4],
  "Europe/Berlin": [52.5, 13.4],
  "Europe/Helsinki": [60.2, 24.9],
  "Europe/Istanbul": [41.0, 29.0],
  "Asia/Dubai": [25.2, 55.3],
  "Asia/Riyadh": [24.7, 46.7],
  "Asia/Karachi": [24.9, 67.0],
  "Asia/Kolkata": [22.6, 88.4],
  "Asia/Singapore": [1.3, 103.8],
  "Asia/Hong_Kong": [22.3, 114.2],
  "Asia/Shanghai": [31.2, 121.5],
  "Asia/Seoul": [37.6, 127.0],
  "Asia/Tokyo": [35.7, 139.7],
  "Australia/Perth": [-31.9, 115.9],
  "Australia/Sydney": [-33.9, 151.2],
  "Pacific/Auckland": [-36.9, 174.8],
  "Pacific/Honolulu": [21.3, -157.8],
};

const stateCoordinates: Record<string, [number, number]> = {
  Alabama: [32.37, -86.3], Alaska: [58.3, -134.4], Arizona: [33.45, -112.07], Arkansas: [34.75, -92.29],
  California: [38.58, -121.49], Colorado: [39.74, -104.99], Connecticut: [41.76, -72.68], Delaware: [39.16, -75.52],
  Florida: [30.44, -84.28], Georgia: [33.75, -84.39], Hawaii: [21.31, -157.86], Idaho: [43.62, -116.2],
  Illinois: [39.8, -89.65], Indiana: [39.77, -86.16], Iowa: [41.59, -93.62], Kansas: [39.05, -95.68],
  Kentucky: [38.2, -84.87], Louisiana: [30.45, -91.14], Maine: [44.31, -69.78], Maryland: [38.98, -76.49],
  Massachusetts: [42.36, -71.06], Michigan: [42.73, -84.56], Minnesota: [44.95, -93.09], Mississippi: [32.3, -90.18],
  Missouri: [38.58, -92.17], Montana: [46.59, -112.02], Nebraska: [40.81, -96.68], Nevada: [39.16, -119.77],
  "New Hampshire": [43.21, -71.54], "New Jersey": [40.22, -74.77], "New Mexico": [35.69, -105.94], "New York": [42.65, -73.76],
  "North Carolina": [35.78, -78.64], "North Dakota": [46.81, -100.78], Ohio: [39.96, -83.0], Oklahoma: [35.47, -97.52],
  Oregon: [44.94, -123.03], Pennsylvania: [40.26, -76.88], "Rhode Island": [41.82, -71.41], "South Carolina": [34.0, -81.03],
  "South Dakota": [44.37, -100.35], Tennessee: [36.16, -86.78], Texas: [30.27, -97.74], Utah: [40.76, -111.89],
  Vermont: [44.26, -72.58], Virginia: [37.54, -77.44], Washington: [47.04, -122.9], "West Virginia": [38.35, -81.63],
  Wisconsin: [43.07, -89.4], Wyoming: [41.14, -104.82],
};

function coordinatesForTimezone(timezone?: string): [number, number] {
  return timezoneCoordinates[timezone ?? "UTC"] ?? timezoneCoordinates.UTC;
}

function coordinatesForMember(member: Member): [number, number] {
  return stateCoordinates[member.state ?? ""] ?? coordinatesForTimezone(timezoneForMember(member));
}

const initialMembers: Member[] = [
  { id: "m1", name: "Amanda", role: "Designated Support Engineer", state: "Florida", timezone: "America/New_York", quarterlyHours: { [currentQuarter]: 82 } },
  { id: "m2", name: "Julie", role: "Designated Support Engineer", state: "North Carolina", timezone: "America/New_York", quarterlyHours: { [currentQuarter]: 76 } },
  { id: "m3", name: "Misti", role: "Designated Support Engineer", state: "Washington", timezone: "America/Los_Angeles", quarterlyHours: { [currentQuarter]: 88 } },
  { id: "m4", name: "Sam", role: "Designated Support Engineer", state: "Oregon", timezone: "America/Los_Angeles", quarterlyHours: { [currentQuarter]: 64 } },
  { id: "m5", name: "Nathan", role: "Designated Support Engineer", state: "New York", timezone: "America/New_York", quarterlyHours: { [currentQuarter]: 92 } },
];

const initialCustomers: Customer[] = [
  { id: "c1", name: "Bank", image: "", memberId: "m1", temperature: 4, tickets: {}, programs: [] },
  { id: "c2", name: "Edu Institution", image: "", memberId: "m2", temperature: 6, tickets: {}, programs: [] },
  { id: "c3", name: "Hospital", image: "", memberId: "m3", temperature: 3, tickets: {}, programs: [] },
  { id: "c4", name: "Bigger Bank", image: "", memberId: "m4", temperature: 7, tickets: {}, programs: [] },
  { id: "c5", name: "Smaller Bank", image: "", memberId: "m5", temperature: 5, tickets: {}, programs: [] },
  { id: "c6", name: "Retail Store", image: "", memberId: "m1", temperature: 4, tickets: {}, programs: [] },
];

function readSaved<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) as T : fallback;
  } catch {
    return fallback;
  }
}

function clampScaleValue(value: number, max: number) {
  return Math.max(0, Math.min(max, Number.isFinite(value) ? value : 0));
}

function normalizeAccountName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function accountNameSimilarity(left: string, right: string) {
  const first = normalizeAccountName(left);
  const second = normalizeAccountName(right);
  if (!first || !second) return 0;
  if (first === second) return 1;
  if (first.includes(second) || second.includes(first)) return 0.9;
  const previous = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let firstIndex = 1; firstIndex <= first.length; firstIndex++) {
    let diagonal = previous[0];
    previous[0] = firstIndex;
    for (let secondIndex = 1; secondIndex <= second.length; secondIndex++) {
      const above = previous[secondIndex];
      previous[secondIndex] = Math.min(
        previous[secondIndex] + 1,
        previous[secondIndex - 1] + 1,
        diagonal + (first[firstIndex - 1] === second[secondIndex - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return 1 - previous[second.length] / Math.max(first.length, second.length);
}

function matchCustomer(accountName: string, customers: Customer[]) {
  const ranked = customers
    .map((customer) => ({ customer, score: accountNameSimilarity(accountName, customer.name) }))
    .sort((left, right) => right.score - left.score);
  if (!ranked[0] || ranked[0].score < 0.5 || ranked[0].score === ranked[1]?.score) return undefined;
  return ranked[0].customer;
}

function loadMembers(key = "capacity-members") {
  const saved = readSaved(key, initialMembers);
  const existingIds = new Set(saved.map((member) => member.id));
  const migrated = saved.map((member) => {
    const starter = initialMembers.find((item) => item.id === member.id);
    const quarterlyHours = Object.fromEntries(Object.entries(member.quarterlyHours ?? {}).map(([period, hours]) => [
      period,
      clampScaleValue(hours, 100),
    ]));
    return {
      ...member,
      role: "Designated Support Engineer",
      state: member.state ?? starter?.state ?? "New York",
      timezone: member.timezone ?? starter?.timezone ?? stateTimezones[member.state ?? ""] ?? "UTC",
      quarterlyHours,
    };
  });
  return [...migrated, ...initialMembers.filter((member) => !existingIds.has(member.id))];
}

function loadCustomers(key = "capacity-customers") {
  const saved = readSaved(key, initialCustomers);
  const existingIds = new Set(saved.map((customer) => customer.id));
  const migrated = saved.map((customer) => {
    const starter = initialCustomers.find((item) => item.id === customer.id);
    return starter
      ? { ...customer, image: customer.image || starter.image }
      : customer;
  });
  return [...migrated, ...initialCustomers.filter((customer) => !existingIds.has(customer.id))];
}

function readImageAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
}

function ticketPoints(tickets: number, settings: DashboardSettings) {
  if (tickets <= 0) return 0;
  if (tickets < settings.ticketTwoStarts) return 1;
  if (tickets < settings.ticketThreeStarts) return 2;
  if (tickets < settings.ticketFourStarts) return 3;
  return 4;
}

function renewalApproaching(renewalDate: string | undefined, renewalDays: number) {
  if (!renewalDate || !/^\d{4}-\d{2}-\d{2}$/.test(renewalDate)) return false;
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const renewalUtc = Date.parse(`${renewalDate}T00:00:00Z`);
  const daysUntilRenewal = (renewalUtc - todayUtc) / 86400000;
  return daysUntilRenewal >= 0 && daysUntilRenewal < renewalDays;
}

function darkBackground(color: string) {
  const channels = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 < 0.18;
}

function memberWorkloadPoints(member: Member, customers: Customer[], quarter: string, settings: DashboardSettings) {
  const assignedCustomers = customers.filter((customer) => customer.memberId === member.id);
  const ticketWorkloadPoints = assignedCustomers.reduce((sum, customer) => sum + ticketPoints(customer.tickets[quarter] ?? 0, settings), 0);
  const temperaturePoints = assignedCustomers.reduce((sum, customer) => sum + customer.temperature, 0);
  const sessionHoursPoints = clampScaleValue(member.quarterlyHours[quarter] ?? 0, 100) > settings.sessionPointAfter ? 1 : 0;
  return ticketWorkloadPoints + temperaturePoints + sessionHoursPoints;
}

function timezoneCapacitySummary(members: Member[], customers: Customer[], quarter: string, settings: DashboardSettings) {
  const grouped = new Map<string, { members: number; availablePoints: number; totalPoints: number }>();
  for (const member of members) {
    const timezone = timezoneForMember(member);
    const group = grouped.get(timezone) ?? { members: 0, availablePoints: 0, totalPoints: 0 };
    group.members++;
    group.totalPoints += settings.capacityPoints;
    group.availablePoints += Math.max(0, settings.capacityPoints - memberWorkloadPoints(member, customers, quarter, settings));
    grouped.set(timezone, group);
  }
  return [...grouped].map(([timezone, capacity]) => ({
    timezone,
    ...capacity,
    percentage: capacity.totalPoints ? Math.round((capacity.availablePoints / capacity.totalPoints) * 100) : 0,
  }));
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
}

function parseCsvLine(line: string) {
  return (line.match(/(".*?"|[^,]+)(?=\s*,|\s*$)/g) ?? [])
    .map((cell) => cell.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

type TimezonePickerProps = {
  id: string;
  value: string;
  onChange: (timezone: string) => void;
  required?: boolean;
};

function TimezonePicker({ id, value, onChange, required = true }: TimezonePickerProps) {
  return (
    <div className="timezone-picker">
      <label className="field-label" htmlFor={id}>US time zone</label>
      <div className="select-shell">
        <select id={id} value={value} required={required} onChange={(event) => onChange(event.target.value)}>
          <option value="">Choose a time zone…</option>
          {value && !timeZones.some((timezone) => timezone.value === value) && <option value={value}>{value}</option>}
          {timeZones.map((timezone) => <option key={timezone.value} value={timezone.value}>{timezone.label}</option>)}
        </select>
      </div>
      <span className="field-hint">Ordered east to west, followed by Alaska and Hawaii.</span>
    </div>
  );
}

type NumberSettingProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
};

function NumberSetting({ id, label, value, min, max, onChange }: NumberSettingProps) {
  return <div><label className="field-label" htmlFor={id}>{label}</label><input id={id} type="number" min={min} max={max} step="1" required value={Number.isFinite(value) ? value : ""} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} /></div>;
}

export default function App() {
  const [legacyDataOwnerId] = useState(() => localStorage.getItem("capacity-data-owner"));
  const [members, setMembers] = useState<Member[]>(() => !authenticationRequired && legacyDataOwnerId ? loadMembers(`capacity-members:${legacyDataOwnerId}`) : loadMembers());
  const [customers, setCustomers] = useState<Customer[]>(() => !authenticationRequired && legacyDataOwnerId ? loadCustomers(`capacity-customers:${legacyDataOwnerId}`) : loadCustomers());
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [settings, setSettings] = useState<DashboardSettings>(() => loadSettings(!authenticationRequired && legacyDataOwnerId ? `capacity-settings:${legacyDataOwnerId}` : "capacity-settings"));
  const [settingsDraft, setSettingsDraft] = useState<DashboardSettings>(settings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [authLoading, setAuthLoading] = useState(authenticationRequired && authConfigured);
  const [accountDataReady, setAccountDataReady] = useState(!authenticationRequired);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authPasswordConfirm, setAuthPasswordConfirm] = useState("");
  const [authDriveChoice, setAuthDriveChoice] = useState<DriveProvider>("google");
  const [connectedDrive, setConnectedDrive] = useState<DriveProvider | null>(null);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [isSavingReportToDrive, setIsSavingReportToDrive] = useState(false);
  const [quarter, setQuarter] = useState(currentQuarter);
  const [newMember, setNewMember] = useState("");
  const [newMemberState, setNewMemberState] = useState("");
  const [newMemberTimezone, setNewMemberTimezone] = useState("");
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [newCustomer, setNewCustomer] = useState("");
  const [newCustomerPrograms, setNewCustomerPrograms] = useState<string[]>([]);
  const [newCustomerImage, setNewCustomerImage] = useState("");
  const [newCustomerRenewalDate, setNewCustomerRenewalDate] = useState("");
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [movingCustomerId, setMovingCustomerId] = useState("");
  const [moveToMemberId, setMoveToMemberId] = useState("");
  const [activeDialog, setActiveDialog] = useState<ActionDialog>(null);
  const [listDialog, setListDialog] = useState<ListDialog>(null);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [manualTicketEntries, setManualTicketEntries] = useState([{ month: "", count: "" }]);
  const [manualTicketMemberId, setManualTicketMemberId] = useState("");
  const [manualTicketCustomerId, setManualTicketCustomerId] = useState("");
  const [manualHoursCount, setManualHoursCount] = useState("");
  const [manualHoursMemberId, setManualHoursMemberId] = useState("");
  const [emailReport, setEmailReport] = useState<ReportSnapshot | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportScope, setReportScope] = useState<ReportScope>("team");
  const [reportMemberIds, setReportMemberIds] = useState<string[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const [portfolioOverrides, setPortfolioOverrides] = useState<Record<string, boolean>>({});
  const [actionFeedback, setActionFeedback] = useState("");
  const [importNotice, setImportNotice] = useState("");
  const [pendingAlignment, setPendingAlignment] = useState<{ customerId: string; memberId: string } | null>(null);
  const [alignmentType, setAlignmentType] = useState<AlignmentType>("permanent");
  const [coverageForMemberId, setCoverageForMemberId] = useState("");
  const mapContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    let latestCheck = 0;
    const updateConnection = () => {
      const checkId = ++latestCheck;
      if (!navigator.onLine) { setIsOnline(false); return; }
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const url = new URL(import.meta.env.BASE_URL, window.location.origin);
      url.searchParams.set("_network_check", String(Date.now()));
      void fetch(url, { cache: "no-store", signal: controller.signal }).then((response) => {
        if (active && checkId === latestCheck) setIsOnline(response.ok);
      }).catch(() => {
        if (active && checkId === latestCheck) setIsOnline(false);
      }).finally(() => window.clearTimeout(timeout));
    };
    const offerInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    const installed = () => setInstallPrompt(null);
    updateConnection();
    const interval = window.setInterval(updateConnection, 30000);
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    window.addEventListener("beforeinstallprompt", offerInstall);
    window.addEventListener("appinstalled", installed);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      window.removeEventListener("beforeinstallprompt", offerInstall);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const settingsButton = settingsButtonRef.current;
    document.getElementById("settings-accent")?.focus();
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setSettingsOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => { window.removeEventListener("keydown", closeOnEscape); settingsButton?.focus(); };
  }, [settingsOpen]);

  useEffect(() => {
    if (!authenticationRequired || !supabase) {
      return;
    }
    let active = true;
    const applySession = (session: Session | null) => {
      if (!active) return;
      if (session && localStorage.getItem("capacity-session-expired") === "true") {
        setAuthSession(null);
        setConnectedDrive(null);
        setDriveAccessToken(null);
        setAuthLoading(false);
        return;
      }
      const startedAt = Number(localStorage.getItem("capacity-login-started-at") ?? 0);
      if (session && startedAt && Date.now() - startedAt >= 8 * 60 * 60 * 1000) {
        localStorage.removeItem("capacity-login-started-at");
        localStorage.setItem("capacity-session-expired", "true");
        setAuthMessage("Your 8-hour session expired. Please sign in again.");
        void supabase?.auth.signOut({ scope: "local" });
        setAuthSession(null);
        setConnectedDrive(null);
        setDriveAccessToken(null);
        setAuthLoading(false);
        return;
      }
      if (session && !startedAt) localStorage.setItem("capacity-login-started-at", String(Date.now()));
      setAuthSession(session);
      const metadata = session?.user.user_metadata ?? {};
      const savedDrive = metadata.connected_drive as DriveProvider | undefined;
      const preferredDrive = metadata.preferred_drive as DriveProvider | undefined;
      setConnectedDrive(savedDrive === "google" || savedDrive === "onedrive" ? savedDrive : null);
      if (preferredDrive === "google" || preferredDrive === "onedrive") setAuthDriveChoice(preferredDrive);
      setDriveAccessToken((session as SessionWithProviderToken | null)?.provider_token ?? null);
      setAuthLoading(false);
    };
    void supabase.auth.getSession().then(({ data }) => applySession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session && localStorage.getItem("capacity-session-expired") !== "true" && !localStorage.getItem("capacity-login-started-at")) {
        localStorage.setItem("capacity-login-started-at", String(Date.now()));
      }
      if (event === "SIGNED_OUT") localStorage.removeItem("capacity-login-started-at");
      applySession(session);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [legacyDataOwnerId]);

  useEffect(() => {
    if (!authenticationRequired) return;
    const userId = authSession?.user.id;
    if (!userId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const memberKey = `capacity-members:${userId}`;
      const customerKey = `capacity-customers:${userId}`;
      const legacyOwner = localStorage.getItem("capacity-data-owner");
      if (!localStorage.getItem(memberKey) && !localStorage.getItem(customerKey) && !legacyOwner) {
        setMembers(loadMembers());
        setCustomers(loadCustomers());
        const migratedSettings = loadSettings("capacity-settings");
        setSettings(migratedSettings);
        localStorage.setItem(`capacity-settings:${userId}`, JSON.stringify(migratedSettings));
        localStorage.setItem("capacity-data-owner", userId);
      } else {
        setMembers(loadMembers(memberKey));
        setCustomers(loadCustomers(customerKey));
        setSettings(loadSettings(`capacity-settings:${userId}`));
      }
      setPortfolioOverrides({});
      setAccountDataReady(true);
    });
    return () => { active = false; };
  }, [authSession?.user.id]);

  useEffect(() => {
    if (!accountDataReady) return;
    const userId = authenticationRequired ? authSession?.user.id : legacyDataOwnerId;
    localStorage.setItem(userId ? `capacity-members:${userId}` : "capacity-members", JSON.stringify(members));
  }, [members, authSession?.user.id, accountDataReady, legacyDataOwnerId]);

  useEffect(() => {
    if (!accountDataReady) return;
    const userId = authenticationRequired ? authSession?.user.id : legacyDataOwnerId;
    localStorage.setItem(userId ? `capacity-customers:${userId}` : "capacity-customers", JSON.stringify(customers));
  }, [customers, authSession?.user.id, accountDataReady, legacyDataOwnerId]);

  useEffect(() => {
    if (!authenticationRequired || !authSession || !supabase) return;
    const startedAt = Number(localStorage.getItem("capacity-login-started-at") ?? Date.now());
    const remaining = Math.max(0, 8 * 60 * 60 * 1000 - (Date.now() - startedAt));
    const timeout = window.setTimeout(() => {
      localStorage.removeItem("capacity-login-started-at");
      localStorage.setItem("capacity-session-expired", "true");
      setAuthMessage("Your 8-hour session expired. Please sign in again.");
      void supabase?.auth.signOut({ scope: "local" });
    }, remaining);
    return () => window.clearTimeout(timeout);
  }, [authSession]);

  useEffect(() => {
    if (!authenticationRequired || !authSession || !supabase) return;
    const pendingDrive = localStorage.getItem("capacity-pending-drive") as DriveProvider | null;
    if (!pendingDrive) return;
    const providerId = pendingDrive === "google" ? "google" : "azure";
    const identityLinked = authSession.user.identities?.some((identity) => identity.provider === providerId);
    if (!identityLinked) return;
    let active = true;
    void supabase.auth.updateUser({ data: { connected_drive: pendingDrive, preferred_drive: pendingDrive } }).then(({ error }) => {
      if (!active) return;
      if (error) {
        setAuthMessage(error.message);
        return;
      }
      localStorage.removeItem("capacity-pending-drive");
      setConnectedDrive(pendingDrive);
      setAuthDriveChoice(pendingDrive);
      setDriveAccessToken((authSession as SessionWithProviderToken).provider_token ?? null);
      setAuthMessage(`${pendingDrive === "google" ? "Google Drive" : "OneDrive"} connected.`);
    });
    return () => { active = false; };
  }, [authSession]);

  useEffect(() => {
    if (!mapOpen || !isOnline || !mapContainerRef.current) return;
    const map = L.map(mapContainerRef.current, { worldCopyJump: true, minZoom: 0 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);
    const markers = members.map((member) => {
      const used = memberWorkloadPoints(member, customers, quarter, settings);
      return {
        name: member.name,
        state: member.state ?? "State unknown",
        detail: `${member.name} · ${member.state ?? "State unknown"} · ${timezoneForMember(member)}`,
        available: Math.max(0, Math.round((1 - used / settings.capacityPoints) * 100)),
        fill: Math.min(100, (used / settings.capacityPoints) * 100),
        coordinates: coordinatesForMember(member),
      };
    });
    const memberBounds = L.latLngBounds(members.map((member) => coordinatesForMember(member)));
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
      if (members.length > 1) map.fitBounds(memberBounds, { padding: [42, 42], maxZoom: map.getSize().x < 500 ? 3 : 4 });
      else map.fitWorld({ padding: [8, 8] });
      const placedPoints: L.Point[] = [];
      const mapSize = map.getSize();
      for (const marker of markers) {
        const statePoint = map.latLngToContainerPoint(marker.coordinates);
        const offsets: [number, number][] = [[0, 0], [68, 0], [-68, 0], [0, 68], [0, -68], [68, 68], [-68, 68], [68, -68], [-68, -68], [136, 0], [-136, 0], [0, 136], [0, -136]];
        const displayPoint = offsets
          .map(([x, y]) => statePoint.add([x, y]))
          .find((point) => point.x >= 31 && point.x <= mapSize.x - 31 && point.y >= 52 && point.y <= mapSize.y - 10 &&
            placedPoints.every((placed) => Math.abs(placed.x - point.x) >= 62 || Math.abs(placed.y - point.y) >= 62)) ?? statePoint;
        const displayCoordinates = map.containerPointToLatLng(displayPoint);
        if (displayPoint.distanceTo(statePoint) > 8) {
          L.polyline([marker.coordinates, displayCoordinates], { color: "#6f46a6", weight: 1, opacity: 0.55, dashArray: "2 4", interactive: false }).addTo(map);
        }
        const icon = L.divIcon({
          className: "team-map-leaflet-icon",
          html: `<span class="team-map-marker"><b class="team-map-percent ${marker.available < 25 ? "low" : ""}">${marker.available}%</b><span class="team-map-face" style="background-image:linear-gradient(to top,${settings.accentColor}80 ${marker.fill}%,transparent ${marker.fill}%)">${escapeHtml(initials(marker.name))}</span><i class="team-map-pointer"></i></span>`,
          iconSize: [62, 62],
          iconAnchor: [31, 52],
        });
        const popup = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = marker.name;
        const detail = document.createElement("span");
        detail.textContent = marker.detail;
        popup.append(name, detail);
        L.marker(displayCoordinates, { icon, title: marker.detail }).addTo(map).bindPopup(popup);
        placedPoints.push(displayPoint);
      }
    }, 100);
    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
    };
  }, [mapOpen, isOnline, members, customers, quarter, settings]);
  useEffect(() => {
    if (!actionFeedback) return;
    const timeout = window.setTimeout(() => setActionFeedback(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [actionFeedback]);

  function showFeedback(message: string) {
    setActionFeedback(message);
  }

  function updateCustomer(id: string, updates: Partial<Customer>, message = "Dashboard updated.") {
    setCustomers((all) => all.map((customer) =>
      customer.id === id ? { ...customer, ...updates } : customer
    ));
    showFeedback(message);
  }

  async function importTicketsCsv(file?: File) {
    if (!file) return;
    const text = await file.text();
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) {
      setImportNotice("The ticket CSV has no ticket rows.");
      return;
    }

    const headers = parseCsvLine(lines[0]).map((header) => header.trim().toLowerCase().replace(/[_-]+/g, " "));
    const accountIndex = headers.indexOf("account name");
    const quarterIndex = headers.indexOf("quarter");
    const dateIndex = headers.findIndex((header) => ["date", "ticket date", "created date", "opened date", "created at", "opened at"].includes(header));
    const monthIndex = headers.findIndex((header) => ["month", "ticket month"].includes(header));
    const ticketMonthIndex = dateIndex >= 0 ? dateIndex : monthIndex;

    if (accountIndex < 0) {
      setImportNotice("Ticket CSV needs an Account Name column.");
      return;
    }

    const increments = new Map<string, { quarters: Record<string, number>; months: Record<string, number> }>();
    let importedRows = 0;
    let skippedRows = 0;
    for (const line of lines.slice(1)) {
      const cells = parseCsvLine(line);
      const accountName = cells[accountIndex]?.trim();
      const customer = accountName ? matchCustomer(accountName, customers) : undefined;
      if (!customer) {
        skippedRows++;
        continue;
      }
      const explicitQuarter = cells[quarterIndex]?.trim();
      const ticketMonth = ticketMonthIndex >= 0 ? parseTicketMonth(cells[ticketMonthIndex] ?? "", explicitQuarter || quarter) : undefined;
      const rowQuarter = explicitQuarter || (ticketMonth ? quarterForMonth(ticketMonth) : undefined) || quarter;
      const customerIncrements = increments.get(customer.id) ?? { quarters: {}, months: {} };
      customerIncrements.quarters[rowQuarter] = (customerIncrements.quarters[rowQuarter] ?? 0) + 1;
      if (ticketMonth && quarterForMonth(ticketMonth) === rowQuarter) {
        customerIncrements.months[ticketMonth] = (customerIncrements.months[ticketMonth] ?? 0) + 1;
      }
      increments.set(customer.id, customerIncrements);
      importedRows++;
    }
    setCustomers((all) => all.map((customer) => {
      const customerIncrements = increments.get(customer.id);
      if (!customerIncrements) return customer;
      const tickets = { ...customer.tickets };
      for (const [rowQuarter, count] of Object.entries(customerIncrements.quarters)) {
        tickets[rowQuarter] = (tickets[rowQuarter] ?? 0) + count;
      }
      return {
        ...customer,
        tickets,
        ...(Object.keys(customerIncrements.months).length ? { ticketMonths: { ...customer.ticketMonths, ...Object.fromEntries(Object.entries(customerIncrements.months).map(([month, count]) => [month, (customer.ticketMonths?.[month] ?? 0) + count])) } } : {}),
      };
    }));
    setImportNotice(`${importedRows} ticket row${importedRows === 1 ? "" : "s"} imported${skippedRows ? `; ${skippedRows} skipped because no unique 50%+ customer match was found` : ""}.`);
    if (importedRows) showFeedback(`${importedRows} ticket row${importedRows === 1 ? "" : "s"} imported.`);
  }

  async function importSessionHoursCsv(file?: File) {
    if (!file) return;
    const text = await file.text();
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) {
      setImportNotice("The session hours CSV has no data rows.");
      return;
    }

    const headers = parseCsvLine(lines[0]).map((header) => header.trim().toLowerCase().replace(/[_-]+/g, " "));
    const memberIndex = headers.findIndex((header) => ["member", "team member", "name"].includes(header));
    const hoursIndex = headers.findIndex((header) => ["hours", "session hours", "session hours this quarter"].includes(header));
    const quarterIndex = headers.indexOf("quarter");

    if (memberIndex < 0 || hoursIndex < 0) {
      setImportNotice("Session hours CSV needs member and hours columns.");
      return;
    }

    const updates = new Map<string, Record<string, number>>();
    let importedRows = 0;
    let skippedRows = 0;
    for (const line of lines.slice(1)) {
      const cells = parseCsvLine(line);
      const memberName = cells[memberIndex]?.trim();
      const hoursValue = cells[hoursIndex]?.trim();
      const hours = Number(hoursValue);
      const member = members.find((item) => item.name.toLowerCase() === memberName?.toLowerCase());
      if (!memberName || !member || !hoursValue || !Number.isFinite(hours) || hours < 0) {
        skippedRows++;
        continue;
      }
      const rowQuarter = cells[quarterIndex]?.trim() || quarter;
      const memberTotals = updates.get(member.id) ?? {};
      memberTotals[rowQuarter] = (memberTotals[rowQuarter] ?? 0) + hours;
      updates.set(member.id, memberTotals);
      importedRows++;
    }

    setMembers((all) => all.map((member) => {
      const importedHours = updates.get(member.id);
      return importedHours
        ? {
          ...member,
          quarterlyHours: {
            ...member.quarterlyHours,
            ...Object.fromEntries(Object.entries(importedHours).map(([rowQuarter, hours]) => [rowQuarter, clampScaleValue(hours, 100)])),
          },
        }
        : member;
    }));
    setImportNotice(`${importedRows} session-hour row${importedRows === 1 ? "" : "s"} imported${skippedRows ? `; ${skippedRows} skipped` : ""}.`);
    if (importedRows) showFeedback(`${importedRows} session-hour row${importedRows === 1 ? "" : "s"} imported.`);
  }

  function confirmAlignment() {
    if (!pendingAlignment || (alignmentType === "temporary" && !coverageForMemberId)) return;
    updateCustomer(pendingAlignment.customerId, {
      memberId: pendingAlignment.memberId,
      alignmentType,
      coverageForMemberId: alignmentType === "temporary" ? coverageForMemberId : undefined,
    }, "Customer alignment saved.");
    setPendingAlignment(null);
  }

  function openManualTicketDialog() {
    setManualTicketMemberId("");
    setManualTicketCustomerId("");
    setManualTicketEntries([{ month: "", count: "" }]);
    setActiveDialog("manual-ticket");
  }

  function submitManualTicket() {
    const customer = customers.find((item) => item.id === manualTicketCustomerId && item.memberId === manualTicketMemberId);
    const months = quarterMonths(quarter).map((month) => month.key);
    if (!customer || manualTicketEntries.some((entry) => !months.includes(entry.month) || !Number.isInteger(Number(entry.count)) || Number(entry.count) < 1)) return;
    const ticketMonths = { ...customer.ticketMonths };
    let total = 0;
    for (const entry of manualTicketEntries) {
      const count = Number(entry.count);
      ticketMonths[entry.month] = (ticketMonths[entry.month] ?? 0) + count;
      total += count;
    }
    updateCustomer(customer.id, {
      tickets: { ...customer.tickets, [quarter]: (customer.tickets[quarter] ?? 0) + total },
      ticketMonths,
    }, `${total} ticket${total === 1 ? "" : "s"} added to ${customer.name}.`);
    setActiveDialog(null);
  }

  function openManualHoursDialog() {
    setManualHoursMemberId(members[0]?.id ?? "");
    setManualHoursCount("");
    setActiveDialog("manual-hours");
  }

  function openAddMemberDialog() {
    setEditingMemberId(null);
    setNewMember("");
    setNewMemberState("");
    setNewMemberTimezone("");
    setActiveDialog("add-member");
  }

  function openAddCustomerDialog() {
    setEditingCustomerId(null);
    setNewCustomer("");
    setNewCustomerPrograms([]);
    setNewCustomerImage("");
    setNewCustomerRenewalDate("");
    setActiveDialog("add-customer");
  }

  function openEditMemberDialog(member: Member) {
    setEditingMemberId(member.id);
    setNewMember(member.name);
    setNewMemberState(member.state ?? "");
    setNewMemberTimezone(member.timezone ?? "");
    setListDialog(null);
    setActiveDialog("add-member");
  }

  function openEditCustomerDialog(customer: Customer) {
    setEditingCustomerId(customer.id);
    setNewCustomer(customer.name);
    setNewCustomerPrograms(customer.programs ?? []);
    setNewCustomerImage(customer.image);
    setNewCustomerRenewalDate(customer.renewalDate ?? "");
    setListDialog(null);
    setActiveDialog("add-customer");
  }

  function openMoveCustomer(customer: Customer) {
    setMovingCustomerId(customer.id);
    setMoveToMemberId(members.find((member) => member.id !== customer.memberId)?.id ?? "");
    setActiveDialog("move-customer");
  }

  function submitMoveCustomer() {
    const customer = customers.find((item) => item.id === movingCustomerId);
    const member = members.find((item) => item.id === moveToMemberId);
    if (!customer || !member || customer.memberId === member.id) return;
    updateCustomer(customer.id, { memberId: member.id }, `${customer.name} moved to ${member.name}.`);
    setActiveDialog(null);
    setMovingCustomerId("");
  }

  function openReportScopeDialog() {
    setReportScope("team");
    setReportMemberIds([]);
    setActiveDialog("report-options");
  }

  async function uploadCustomerImage(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showFeedback("Choose an image file to upload.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showFeedback("Customer images must be smaller than 2 MB.");
      return;
    }
    try {
      setNewCustomerImage(await readImageAsDataUrl(file));
    } catch {
      showFeedback("Could not read the selected customer image.");
    }
  }

  function submitManualHours() {
    const hours = Number(manualHoursCount);
    const member = members.find((item) => item.id === manualHoursMemberId);
    if (!member || !Number.isFinite(hours) || hours <= 0) return;
    const total = clampScaleValue((member.quarterlyHours[quarter] ?? 0) + hours, 100);
    setMembers((all) => all.map((item) => item.id === member.id
      ? { ...item, quarterlyHours: { ...item.quarterlyHours, [quarter]: total } }
      : item
    ));
    setActiveDialog(null);
    showFeedback(`${member.name}'s session hours updated to ${total} for ${quarter}.`);
  }

  function confirmDelete() {
    if (!deleteRequest || deleteConfirmation.trim().toLowerCase() !== "delete") return;
    if (deleteRequest.type === "customer") {
      const customer = customers.find((item) => item.id === deleteRequest.id);
      setCustomers((all) => all.filter((item) => item.id !== deleteRequest.id));
      showFeedback(`${customer?.name ?? "Customer"} deleted.`);
    } else {
      const member = members.find((item) => item.id === deleteRequest.id);
      setMembers((all) => all.filter((item) => item.id !== deleteRequest.id));
      setCustomers((all) => all.map((customer) => customer.memberId === deleteRequest.id
        ? { ...customer, memberId: "" }
        : customer
      ));
      showFeedback(`${member?.name ?? "Team member"} deleted. Their customers are now unassigned.`);
    }
    setDeleteRequest(null);
    setDeleteConfirmation("");
  }

  const memberStats = members.map((member) => {
    const assigned = customers.filter((customer) => customer.memberId === member.id);
    const used = memberWorkloadPoints(member, customers, quarter, settings);
    return {
      member,
      assigned,
      used,
      available: Math.max(0, Math.round((1 - used / settings.capacityPoints) * 100)),
      fill: Math.min(100, (used / settings.capacityPoints) * 100),
      sessionHours: clampScaleValue(member.quarterlyHours[quarter] ?? 0, 100),
    };
  });

  const totalCapacityPoints = members.length * settings.capacityPoints;
  const availableCapacityPoints = memberStats.reduce((sum, stats) => sum + Math.max(0, settings.capacityPoints - stats.used), 0);
  const availableCapacityPercent = totalCapacityPoints
    ? Math.round((availableCapacityPoints / totalCapacityPoints) * 100)
    : 0;
  const estimatedCustomersMin = Math.floor(availableCapacityPoints / settings.estimateMaxPoints);
  const estimatedCustomersMax = Math.floor(availableCapacityPoints / settings.estimateMinPoints);

  async function createEmailReport() {
    const teamGrid = document.querySelector<HTMLElement>(".member-grid");
    const allMemberCards = Array.from(document.querySelectorAll<HTMLElement>(".member-card"));
    const targetStats = reportScope === "team"
      ? memberStats
      : memberStats.filter(({ member }) => reportMemberIds.includes(member.id));
    if (!teamGrid || !targetStats.length) {
      showFeedback("Select at least one team member for the report.");
      return;
    }
    const targetIds = new Set(targetStats.map(({ member }) => member.id));
    const memberCards = allMemberCards.filter((card) => targetIds.has(card.dataset.memberId ?? ""));
    if (memberCards.length !== targetStats.length) return;
    const previousPortfolioOverrides = portfolioOverrides;
    flushSync(() => {
      setIsGeneratingReport(true);
      setPortfolioOverrides({ ...portfolioOverrides, ...Object.fromEntries([...targetIds].map((id) => [id, true])) });
    });
    try {
      const options = {
        backgroundColor: "#ffffff",
        cacheBust: isOnline,
        pixelRatio: 1.5,
        imagePlaceholder: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48'%3E%3Crect width='48' height='48' fill='%23f3eff8'/%3E%3C/svg%3E",
      };
      const teamImage = reportScope === "team" ? await toPng(teamGrid, options) : "";
      const memberImages = await Promise.all(memberCards.map(async (card, index) => ({
        name: targetStats[index].member.name,
        image: await toPng(card, options),
      })));
      const reportMembers = targetStats.map(({ member }) => member);
      const reportCustomers = reportScope === "team"
        ? customers
        : customers.filter((customer) => targetIds.has(customer.memberId));
      const reportAvailablePoints = targetStats.reduce((sum, stats) => sum + Math.max(0, settings.capacityPoints - stats.used), 0);
      const reportTotalPoints = targetStats.length * settings.capacityPoints;
      const reportCapacityPercent = reportTotalPoints ? Math.round((reportAvailablePoints / reportTotalPoints) * 100) : 0;
      const reportEstimatedMin = Math.floor(reportAvailablePoints / settings.estimateMaxPoints);
      const reportEstimatedMax = Math.floor(reportAvailablePoints / settings.estimateMinPoints);
      const memberUpdates = targetStats.map(({ member, assigned, used, available, sessionHours }) =>
        `${member.name} (${member.state ?? "State unknown"}, ${timezoneForMember(member)}): ${assigned.length} customer${assigned.length === 1 ? "" : "s"}; ${sessionHours} session hours; ${used}/${settings.capacityPoints} workload points; ${available}% capacity available${assigned.length ? `; accounts: ${assigned.map((customer) => `${customer.name} (${customer.tickets[quarter] ?? 0} tickets, temperature ${customer.temperature}/10${customer.flagged ? ", FLAGGED RED" : ""})`).join(", ")}` : ""}.`
      );
      const flaggedCustomers = reportCustomers.filter((customer) => customer.flagged).map((customer) => customer.name);
      const flaggedNote = `Flagged customers: ${flaggedCustomers.length ? flaggedCustomers.join(", ") : "None"}.`;
      const timezoneRowsSummary = timezoneCapacitySummary(reportMembers, reportCustomers, quarter, settings);
      const timezoneNotes = timezoneRowsSummary.map((item) =>
        `${item.timezone}: ${item.availablePoints.toFixed(1)} of ${item.totalPoints} points available (${item.percentage}%, ${item.members} team member${item.members === 1 ? "" : "s"}).`
      );
      const reportTitle = reportScope === "team"
        ? `Alignment Hub Report - ${quarter}`
        : reportScope === "single"
          ? `${targetStats[0].member.name} Capacity Report - ${quarter}`
          : `Selected Team Member Reports - ${quarter}`;
      const body = [
        reportTitle,
        `Available capacity: ${reportAvailablePoints.toFixed(1)} of ${reportTotalPoints} points (${reportCapacityPercent}%).`,
        `Estimated additional customers: ${reportEstimatedMin}-${reportEstimatedMax} (assuming ${settings.estimateMinPoints}-${settings.estimateMaxPoints} points per customer).`,
        "Capacity by timezone:",
        ...timezoneNotes,
        flaggedNote,
        "",
        ...memberUpdates,
        "",
        "Download the generated HTML report and attach it to this email. It contains the selected member tile images and, for team reports, the consolidated capacity image.",
      ].join("\n");
      const memberSections = memberImages.map((item, index) => `
        <section class="member">
          <h2>${escapeHtml(item.name)}</h2>
          <p>${escapeHtml(memberUpdates[index])}</p>
          <img src="${item.image}" alt="${escapeHtml(item.name)} team capacity tile">
        </section>`).join("");
          const timezoneRows = timezoneRowsSummary.map((item) => `<tr><td>${escapeHtml(item.timezone)}</td><td>${item.availablePoints.toFixed(1)} / ${item.totalPoints} pts</td><td>${item.percentage}%</td><td>${item.members}</td></tr>`).join("");
          const emailHtml = `<div style="max-width:720px;margin:0 auto;background:#fff;color:#25222a;font:14px/1.6 Arial,sans-serif;border:1px solid #e8e6eb"><div style="padding:28px 32px;background:#211b2b;color:#fff"><p style="margin:0 0 8px;color:#cbb8e2;font-size:11px;font-weight:bold;letter-spacing:1px">TEAM CAPACITY PLANNER</p><h1 style="margin:0;font-size:24px">${escapeHtml(reportTitle)}</h1><p style="margin:8px 0 0;color:#e3dce9">Quarterly workload and support coverage summary</p><p style="margin:7px 0 0;color:#e3dce9;font-size:12px">To: ${escapeHtml(authSession?.user.email ?? "")}</p></div><div style="padding:24px 32px"><h2 style="margin:0 0 8px;font-size:17px">Capacity overview</h2><p style="margin:0 0 16px">${escapeHtml(`${reportAvailablePoints.toFixed(1)} of ${reportTotalPoints} team points available (${reportCapacityPercent}%). Estimated capacity for ${reportEstimatedMin}-${reportEstimatedMax} additional customers.`)}</p><h2 style="margin:20px 0 8px;font-size:17px">Capacity by timezone</h2><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr style="background:#f3eff8"><th style="padding:8px">Timezone</th><th style="padding:8px">Available</th><th style="padding:8px">Capacity</th><th style="padding:8px">Members</th></tr></thead><tbody>${timezoneRows}</tbody></table><h2 style="margin:20px 0 8px;font-size:17px">Team updates</h2>${memberUpdates.map((update) => `<p style="margin:8px 0;padding:10px 12px;border-left:3px solid #76549b;background:#f8f6fa">${escapeHtml(update)}</p>`).join("")}<p style="margin:18px 0 0;padding:10px 12px;border-radius:3px;background:${flaggedCustomers.length ? "#fff0ef" : "#f4f3f5"};color:${flaggedCustomers.length ? "#a32828" : "#716d78"};font-weight:bold">${escapeHtml(flaggedNote)}</p><p style="margin:18px 0 0;color:#716d78;font-size:12px">The attached HTML report includes the selected team member images${reportScope === "team" ? " and consolidated team screenshot" : ""}.</p></div></div>`;
          const individualReports = targetStats.map((stats, index) => {
            const timezone = timezoneCapacitySummary([stats.member], reportCustomers, quarter, settings)[0];
            const memberCustomers = reportCustomers.filter((customer) => customer.memberId === stats.member.id);
            const memberFlagged = memberCustomers.filter((customer) => customer.flagged).map((customer) => customer.name);
            const memberFlaggedNote = `Flagged customers: ${memberFlagged.length ? memberFlagged.join(", ") : "None"}.`;
            const subject = `${stats.member.name} Alignment Hub Report - ${quarter}`;
            const update = memberUpdates[index];
            const memberEmailHtml = `<div style="max-width:720px;margin:0 auto;background:#fff;color:#25222a;font:14px/1.6 Arial,sans-serif;border:1px solid #e8e6eb"><div style="padding:28px 32px;background:#211b2b;color:#fff"><p style="margin:0 0 8px;color:#cbb8e2;font-size:11px;font-weight:bold;letter-spacing:1px">TEAM CAPACITY PLANNER</p><h1 style="margin:0;font-size:24px">${escapeHtml(subject)}</h1><p style="margin:8px 0 0;color:#e3dce9">Quarterly support capacity update</p><p style="margin:7px 0 0;color:#e3dce9;font-size:12px">To: ${escapeHtml(authSession?.user.email ?? "")}</p></div><div style="padding:24px 32px"><h2 style="margin:0 0 8px;font-size:17px">Member update</h2><p style="padding:10px 12px;border-left:3px solid #76549b;background:#f8f6fa">${escapeHtml(update)}</p><h2 style="margin:20px 0 8px;font-size:17px">Timezone capacity</h2><p>${escapeHtml(`${timezone.timezone}: ${timezone.availablePoints.toFixed(1)} of ${timezone.totalPoints} points available (${timezone.percentage}%).`)}</p><p style="margin-top:18px;padding:10px 12px;background:${memberFlagged.length ? "#fff0ef" : "#f4f3f5"};color:${memberFlagged.length ? "#a32828" : "#716d78"};font-weight:bold">${escapeHtml(memberFlaggedNote)}</p><p style="margin-top:18px;color:#716d78;font-size:12px">The attached HTML report contains ${escapeHtml(stats.member.name)}'s dashboard tile.</p></div></div>`;
            const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:24px;background:#f7f6f8;font:14px/1.6 Arial,sans-serif">${memberEmailHtml}<img src="${memberImages[index].image}" alt="${escapeHtml(stats.member.name)} capacity tile" style="display:block;width:100%;max-width:720px;height:auto;margin:20px auto"></body></html>`;
            return { name: stats.member.name, subject, body: `${subject}\n\n${update}\n${timezone.timezone}: ${timezone.availablePoints.toFixed(1)} of ${timezone.totalPoints} points available (${timezone.percentage}%).\n${memberFlaggedNote}\n\nDownload the HTML report and attach it to the email.`, html, emailHtml: memberEmailHtml, image: memberImages[index].image };
          });
      const html = `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(reportTitle)}</title>
<style>body{margin:0;padding:32px;background:#f7f6f8;color:#17151b;font:15px/1.5 Arial,sans-serif}.report{max-width:1100px;margin:auto}.summary,.member{margin:18px 0;padding:20px;background:#fff;border:1px solid #e8e6eb}.summary img,.member img{display:block;width:100%;height:auto;margin-top:12px}.members{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}.member{margin:0}.member h2{margin:0;font-size:18px}.member p{font-size:13px}</style></head>
        <body><main class="report"><h1>${escapeHtml(reportTitle)}</h1>
        ${teamImage ? `<section class="summary"><h2>Team capacity</h2><p>${escapeHtml(`${availableCapacityPoints.toFixed(1)} of ${totalCapacityPoints} points available (${availableCapacityPercent}%). Estimated ${estimatedCustomersMin}-${estimatedCustomersMax} additional customers at ${settings.estimateMinPoints}-${settings.estimateMaxPoints} points each.`)}</p><p>${escapeHtml(flaggedNote)}</p><img src="${teamImage}" alt="Consolidated team capacity dashboard"></section>` : `<section class="summary"><h2>Timezone capacity</h2><p>${escapeHtml(timezoneNotes.join(" "))}</p><p>${escapeHtml(flaggedNote)}</p></section>`}
<div class="members">${memberSections}</div></main></body></html>`;
          setEmailReport({ subject: reportTitle, recipientEmail: authSession?.user.email ?? "", body, html, emailHtml: emailHtml.replaceAll("TEAM CAPACITY PLANNER", "ALIGNMENT HUB"), teamImage, memberImages, individualReports: individualReports.map((report) => ({ ...report, emailHtml: report.emailHtml.replaceAll("TEAM CAPACITY PLANNER", "ALIGNMENT HUB") })) });
      setActiveDialog("report");
      showFeedback("Email report generated with team and member images.");
    } catch {
      showFeedback("Could not capture the dashboard images. Please retry after images finish loading.");
    } finally {
      setPortfolioOverrides(previousPortfolioOverrides);
      setIsGeneratingReport(false);
    }
  }

  function downloadEmailReport() {
    if (!emailReport) return;
    const url = URL.createObjectURL(new Blob([emailReport.html], { type: "text/html" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `team-capacity-${quarter}-report.html`;
    link.click();
    URL.revokeObjectURL(url);
    showFeedback("Email-ready HTML report downloaded.");
  }

  function downloadIndividualReport(report: IndividualReport) {
    const url = URL.createObjectURL(new Blob([report.html], { type: "text/html" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `team-capacity-${report.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${quarter}.html`;
    link.click();
    URL.revokeObjectURL(url);
    showFeedback(`${report.name}'s report downloaded.`);
  }

  function openEmailDraft() {
    if (!emailReport) return;
    window.location.href = `mailto:${encodeURIComponent(emailReport.recipientEmail)}?subject=${encodeURIComponent(emailReport.subject)}&body=${encodeURIComponent(emailReport.body)}`;
  }

  function openIndividualEmailDraft(report: IndividualReport) {
    window.location.href = `mailto:${encodeURIComponent(authSession?.user.email ?? "")}?subject=${encodeURIComponent(report.subject)}&body=${encodeURIComponent(report.body)}`;
  }

  async function connectDrive(provider: DriveProvider, sessionOverride?: Session | null) {
    if (!supabase || (!authSession && !sessionOverride)) return;
    setAuthBusy(true);
    setAuthMessage("");
    localStorage.setItem("capacity-pending-drive", provider);
    const { data, error } = await supabase.auth.linkIdentity({
      provider: provider === "google" ? "google" : "azure",
      options: {
        redirectTo: window.location.origin,
        scopes: provider === "google" ? "https://www.googleapis.com/auth/drive.file" : "offline_access Files.ReadWrite.AppFolder User.Read",
      },
    });
    if (error || !data.url) {
      localStorage.removeItem("capacity-pending-drive");
      setAuthBusy(false);
      setAuthMessage(error?.message ?? "Could not start the secure drive connection.");
      return;
    }
    window.location.assign(data.url);
  }

  async function uploadHtmlToDrive(fileName: string, html: string) {
    if (!supabase || !connectedDrive) return;
    setIsSavingReportToDrive(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      const token = (data.session as SessionWithProviderToken | null)?.provider_token ?? driveAccessToken;
      if (!token) {
        setAuthMessage("Drive access expired. Reconnect your selected drive and retry.");
        showFeedback("Reconnect your storage drive to save this report.");
        return;
      }
      let response: Response;
      if (connectedDrive === "google") {
        const boundary = `team-capacity-${crypto.randomUUID()}`;
        const metadata = JSON.stringify({ name: fileName, mimeType: "text/html" });
        const payload = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n${html}\r\n--${boundary}--`;
        response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
          body: payload,
        });
      } else {
        response = await fetch(`https://graph.microsoft.com/v1.0/me/drive/special/approot:/${encodeURIComponent(fileName)}:/content`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "text/html" },
          body: html,
        });
      }
      if (!response.ok) throw new Error(`Drive upload failed (${response.status}).`);
      showFeedback(`Report saved to ${connectedDrive === "google" ? "Google Drive" : "OneDrive"}.`);
    } catch (error) {
      showFeedback(error instanceof Error ? error.message : "Could not save the report to your drive.");
    } finally {
      setIsSavingReportToDrive(false);
    }
  }

  function saveReportToDrive() {
    if (emailReport) void uploadHtmlToDrive(`team-capacity-${quarter}-report.html`, emailReport.html);
  }

  function saveIndividualReportToDrive(report: IndividualReport) {
    void uploadHtmlToDrive(`team-capacity-${report.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${quarter}.html`, report.html);
  }

  async function submitAuthForm() {
    if (!supabase) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      if (authMode === "signup") {
        if (authPassword !== authPasswordConfirm) {
          setAuthMessage("The passwords do not match.");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: authEmail,
          password: authPassword,
          options: { data: { preferred_drive: authDriveChoice } },
        });
        if (error) throw error;
        if (!data.session) {
          setAuthMode("login");
          setAuthMessage("Check your email to confirm the account, then sign in to connect your drive.");
          return;
        }
        localStorage.removeItem("capacity-session-expired");
        localStorage.setItem("capacity-login-started-at", String(Date.now()));
        setAuthSession(data.session);
        setDriveAccessToken((data.session as SessionWithProviderToken).provider_token ?? null);
        await connectDrive(authDriveChoice, data.session);
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });
      if (error) throw error;
      localStorage.removeItem("capacity-session-expired");
      localStorage.setItem("capacity-login-started-at", String(Date.now()));
      setAuthSession(data.session);
      setConnectedDrive((data.user.user_metadata?.connected_drive as DriveProvider | undefined) ?? null);
      setDriveAccessToken((data.session as SessionWithProviderToken | null)?.provider_token ?? null);
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    localStorage.removeItem("capacity-login-started-at");
    setAuthSession(null);
    setConnectedDrive(null);
    setDriveAccessToken(null);
    setAccountDataReady(false);
    showFeedback("You have signed out.");
  }

  if (authenticationRequired && (!authConfigured || !supabase)) {
    return (
      <main className="auth-page">
        <section className="auth-panel">
          <div className="brand-mark"><img src="/capacity-scale.svg" alt="" /></div>
          <span className="eyebrow">SECURE WORKSPACE</span>
          <h1>Team Capacity</h1>
          <p>Authentication is not configured for this deployment. Add the Supabase project URL and public anon key to enable dashboard access.</p>
          <code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code>
          <p className="field-hint">See the README for Supabase and drive OAuth setup. No password is stored by this app.</p>
        </section>
      </main>
    );
  }

  if (authenticationRequired && !isOnline && (authLoading || !authSession || !connectedDrive)) {
    return <main className="auth-page"><section className="auth-panel"><h1>Offline</h1><p>Sign-in and drive connection require an internet connection. Reconnect to access this protected account.</p></section></main>;
  }

  if (authenticationRequired && authLoading) return <main className="auth-page"><div className="auth-loading"><span className="report-spinner" />Checking secure session…</div></main>;

  if (authenticationRequired && !authSession) {
    return (
      <main className="auth-page">
        <section className="auth-panel">
          <div className="brand-mark"><img src="/capacity-scale.svg" alt="" /></div>
          <span className="eyebrow">SECURE WORKSPACE</span>
          <h1>{authMode === "signup" ? "Create your account" : "Sign in to Team Capacity"}</h1>
          <p>{authMode === "signup" ? "Create an account and choose its secure report storage drive." : "Sign in to access your team dashboard."}</p>
          <form className="auth-form" onSubmit={(event) => { event.preventDefault(); void submitAuthForm(); }}>
            <label className="field-label" htmlFor="auth-email">Email</label>
            <input id="auth-email" type="email" autoComplete="email" required value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} />
            <label className="field-label" htmlFor="auth-password">Password</label>
            <input id="auth-password" type="password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={8} required value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} />
            {authMode === "signup" && (
              <>
                <label className="field-label" htmlFor="auth-password-confirm">Confirm password</label>
                <input id="auth-password-confirm" type="password" autoComplete="new-password" minLength={8} required value={authPasswordConfirm} onChange={(event) => setAuthPasswordConfirm(event.target.value)} />
                <label className="field-label" htmlFor="auth-drive">Secure storage drive</label>
                <div className="select-shell"><select id="auth-drive" value={authDriveChoice} onChange={(event) => setAuthDriveChoice(event.target.value as DriveProvider)}><option value="google">Google Drive</option><option value="onedrive">OneDrive</option></select></div>
                <p className="field-hint">You will authorize the selected drive after account creation. The dashboard stays locked until it is connected.</p>
              </>
            )}
            {authMessage && <p className="auth-message" role="status">{authMessage}</p>}
            <button type="submit" className="confirm-button" disabled={authBusy}>{authBusy ? "Please wait…" : authMode === "signup" ? "Create account" : "Sign in"}</button>
          </form>
          <button type="button" className="auth-switch" onClick={() => { setAuthMode(authMode === "signup" ? "login" : "signup"); setAuthMessage(""); }}>{authMode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}</button>
        </section>
      </main>
    );
  }

  if (authenticationRequired && !accountDataReady) return <main className="auth-page"><div className="auth-loading"><span className="report-spinner" />Loading your dashboard…</div></main>;

  if (authenticationRequired && !connectedDrive) {
    return (
      <main className="auth-page">
        <section className="auth-panel">
          <div className="brand-mark"><img src="/capacity-scale.svg" alt="" /></div>
          <span className="eyebrow">SECURE STORAGE</span>
          <h1>Connect your report drive</h1>
          <p>Signed in as <b>{authSession?.user.email ?? ""}</b>. Connect a drive to access the dashboard and save reports.</p>
          <label className="field-label" htmlFor="connect-drive-choice">Storage drive</label>
          <div className="select-shell"><select id="connect-drive-choice" value={authDriveChoice} onChange={(event) => setAuthDriveChoice(event.target.value as DriveProvider)}><option value="google">Google Drive</option><option value="onedrive">OneDrive</option></select></div>
          {authMessage && <p className="auth-message" role="status">{authMessage}</p>}
          <button type="button" className="confirm-button" disabled={authBusy} onClick={() => void connectDrive(authDriveChoice)}>{authBusy ? "Connecting…" : `Connect ${authDriveChoice === "google" ? "Google Drive" : "OneDrive"}`}</button>
          <button type="button" className="auth-switch" onClick={() => void signOut()}>Sign out</button>
        </section>
      </main>
    );
  }

  return (
    <main className="app" style={{ "--theme-accent": settings.accentColor, "--theme-background": settings.backgroundColor, "--canvas-ink": darkBackground(settings.backgroundColor) ? "#ffffff" : "#17151b", "--canvas-muted": darkBackground(settings.backgroundColor) ? "#eeeeee" : "#59555f" } as CSSProperties}>
      <header className="app-header">
        <div className="brand-mark dashboard-mark" aria-hidden="true"><span className="workload-mark"><UsersRound /><ChartNoAxesCombined /></span></div>
        <div className="header-copy">
          <span className="eyebrow">OPERATIONS / CAPACITY</span>
          <div className="header-title-row"><h1>Alignment Hub</h1><div className="header-actions">
            <button ref={settingsButtonRef} type="button" className="header-settings" aria-label="Settings" title="Settings" onClick={() => { setSettingsDraft(settings); setSettingsOpen(true); }}><Settings size={19} aria-hidden="true" /></button>
            <a className="header-problem" href="https://github.com/amandabasara/Team-Capacity-Planner/issues/new" target="_blank" rel="noopener noreferrer" aria-disabled={!isOnline} title={isOnline ? "Open a GitHub issue" : "Issue reporting requires an internet connection"} onClick={(event) => { if (!isOnline) { event.preventDefault(); showFeedback("Issue reporting requires an internet connection."); } }}>Report a Problem <ExternalLink size={13} aria-hidden="true" /></a>
            {installPrompt && <button type="button" className="header-install" onClick={async () => { await installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); }}><Download size={14} aria-hidden="true" /> Install</button>}
          </div></div>
          <p>Capacity planning tool for team members designated to specific customers for a proactive and reactive customer support experience.</p>
        </div>
        <section className="capacity-insight" aria-label="Team capacity forecast">
          <div className="capacity-insight-heading">
            <span>AVAILABLE TEAM CAPACITY</span>
            <div className="capacity-actions">
              <button type="button" className="map-launch" aria-label="Open team and customer map" title={isOnline ? "Open global team and customer map" : "Map requires an internet connection"} disabled={!isOnline} onClick={() => setMapOpen(true)}>
                <img src="/map-pin.svg" alt="" />
              </button>
              <strong>{availableCapacityPoints.toFixed(1)} <small>/ {totalCapacityPoints} pts</small></strong>
              <span className={`capacity-percent ${availableCapacityPercent < 25 ? "capacity-percent-caution" : "capacity-percent-good"}`}>{availableCapacityPercent}% available</span>
            </div>
          </div>
          <div className="capacity-insight-track" role="meter" aria-label="Available team capacity" aria-valuemin={0} aria-valuemax={Math.max(totalCapacityPoints, 1)} aria-valuenow={availableCapacityPoints}>
            <span style={{ width: `${availableCapacityPercent}%` }} />
          </div>
          <p>Estimated room for <b>{estimatedCustomersMin}–{estimatedCustomersMax} customers</b><span>at {settings.estimateMinPoints}–{settings.estimateMaxPoints} pts each</span></p>
        </section>
        <div className="quarter-control">
          <label htmlFor="planning-quarter">Planning quarter</label>
          <p>Choose the period shown across the planner.</p>
          <div className="select-shell">
            <select id="planning-quarter" value={quarter} onChange={(event) => { setQuarter(event.target.value); showFeedback(`Dashboard updated to ${event.target.value}.`); }}>
              {quarters.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          {authenticationRequired && authSession && connectedDrive && <div className="auth-session-strip"><span>{authSession.user.email} · {connectedDrive === "google" ? "Google Drive" : "OneDrive"}</span>{!driveAccessToken && <button type="button" className="auth-logout" onClick={() => void connectDrive(connectedDrive)}>Reconnect drive</button>}<button type="button" className="auth-logout" onClick={() => void signOut()}>Sign out</button></div>}
        </div>
      </header>

      {!isOnline && <p className="offline-notice" role="status">Offline: maps, Salesforce, GitHub, and cloud services require an internet connection. Planning data stays on this device.</p>}

      <section className="summary" aria-label="Quarter summary">
        <button type="button" className="summary-item summary-button" onClick={() => setListDialog("members")}><span className="eyebrow">TEAM MEMBERS</span><strong>{members.length}</strong><span className="summary-hint">View team list</span></button>
        <button type="button" className="summary-item summary-button" onClick={() => setListDialog("customers")}><span className="eyebrow">CUSTOMERS</span><strong>{customers.length}</strong><span className="summary-hint">View customer list</span></button>
        <div className="summary-item"><span className="eyebrow">ACTIVE QUARTER</span><strong>{quarter}</strong></div>
      </section>

      <section className="toolbar" aria-label="Planner tools">
        <div>
          <span className="eyebrow">PORTFOLIO LOAD</span>
          <p>Workload combines ticket points, customer temperature, and session hours, measured against {settings.capacityPoints} points per person.</p>
        </div>
        <div className="import-controls">
          <label className="upload-button">
            <span aria-hidden="true">↑</span> Import customer tickets
            <input type="file" accept=".csv,text/csv" aria-label="Import customer tickets CSV" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void importTicketsCsv(file);
            }} />
          </label>
          <label className="upload-button secondary-upload">
            <img className="upload-icon" src="/stop-clock.svg" alt="" /> Import session hours
            <input type="file" accept=".csv,text/csv" aria-label="Import session hours CSV" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void importSessionHoursCsv(file);
            }} />
          </label>
          <button type="button" className="toolbar-action" onClick={openManualTicketDialog}>+ Manual tickets</button>
          <button type="button" className="toolbar-action" onClick={openManualHoursDialog}>+ Manual hours</button>
          <button type="button" className="toolbar-action report-action" disabled={isGeneratingReport} onClick={openReportScopeDialog}>
            {isGeneratingReport && <span className="report-spinner" aria-hidden="true" />}
            {isGeneratingReport ? "Generating report…" : "Generate email report"}
          </button>
          <button type="button" className="toolbar-action" onClick={openAddMemberDialog}>Add team member</button>
          <button type="button" className="toolbar-action" onClick={openAddCustomerDialog}>Add customer</button>
        </div>
      </section>
      {importNotice && <p className="import-notice" role="status">{importNotice}</p>}

      <div className="section-heading">
        <div>
          <span className="eyebrow">PEOPLE & OWNERSHIP</span>
          <h2>Team capacity</h2>
        </div>
        <span className="section-note">{customers.length} customer relationships</span>
      </div>
      <section className="member-grid" aria-label="Team capacity by member">
        {memberStats.map(({ member, assigned, used, available, fill, sessionHours }) => (
          <article className="member-card" key={member.id} data-member-id={member.id}>
            <div className="member-overview">
            <div className="member-heading">
              <div className="member-profile">
                <span className={`available-percent ${available < 25 ? "available-percent-low" : "available-percent-good"}`}>{available}% available</span>
                <div
                  className="member-avatar"
                  style={{ backgroundImage: `linear-gradient(to top, ${settings.accentColor}80 ${fill}%, transparent ${fill}%)` }}
                  title={`${Math.round(fill)}% capacity used, ${available}% available`}
                  aria-label={`${member.name}: ${Math.round(fill)}% capacity used`}
                >{initials(member.name)}</div>
              </div>
              <div className="member-info">
                <h3>{member.name}</h3>
                <span>{member.role}</span>
                <span className="member-timezone">{member.state ?? "State unknown"} · {timezoneForMember(member)}</span>
              </div>
              <span className="customer-count">{assigned.length.toString().padStart(2, "0")}</span>
              <button
                type="button"
                className="icon-button delete-icon-button"
                aria-label={`Delete ${member.name}`}
                title={`Delete ${member.name}`}
                onClick={() => { setDeleteConfirmation(""); setDeleteRequest({ type: "member", id: member.id }); }}
              ><img src="/trash.svg" alt="" /></button>
            </div>

            <div className="capacity-used-field">
              <div className="scale-heading">
                <span className="field-label">Capacity Used</span>
                <output>{used} / {settings.capacityPoints} pts</output>
              </div>
              <p className="field-hint">Ticket, temperature, and session-hour workload.</p>
              <div className="capacity-track" role="meter" aria-label={`${member.name} capacity used`} aria-valuemin={0} aria-valuemax={settings.capacityPoints} aria-valuenow={Math.min(used, settings.capacityPoints)}>
                <span style={{ width: `${fill}%` }} />
              </div>
              <div className="scale-labels capacity-labels"><span>0 pts</span><span>{settings.capacityPoints} pts</span></div>
            </div>

            <div className="session-hours-field">
              <div className="scale-heading">
                <label className="field-label" htmlFor={`hours-${member.id}`}>Session Hours this Quarter</label>
                <output htmlFor={`hours-${member.id}`}>{sessionHours} hrs</output>
              </div>
              <p className="field-hint">Quarterly session-hour plan.</p>
              <div
                className="range-control hours-range"
                role="meter"
                aria-label={`${member.name} session hours this quarter`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={sessionHours}
                aria-valuetext={`${sessionHours} hours; ${settings.sessionGoal}-hour goal`}
                title="Session hours are set by the quarterly CSV import."
              >
                <span className="hours-progress" style={{ width: `${sessionHours}%` }} />
                <span className="goal-marker" style={{ left: `${settings.sessionGoal}%` }} tabIndex={0} aria-label={`${settings.sessionGoal}-hour Key Performance Indicator goal`} title={`Key Performance Indicator: target ${settings.sessionGoal} session hours per quarter.`}>
                  <span className="goal-tooltip">Key Performance Indicator: target {settings.sessionGoal} session hours per quarter.</span>
                </span>
              </div>
              <div className="scale-labels hours-labels"><span>0 hrs</span><span className="goal-label" style={{ left: `clamp(0px, ${settings.sessionGoal}%, calc(100% - 65px))` }}>{settings.sessionGoal} hrs goal</span><span>100 hrs</span></div>
            </div>

            <div className="engagement-heading">
              <div>
                <span className="eyebrow">CUSTOMER PORTFOLIO for {member.name}</span>
                <h3>Active Customer Engagements</h3>
                <button
                  type="button"
                  className="portfolio-toggle"
                  aria-expanded={portfolioOverrides[member.id] ?? settings.expandPortfolios}
                  aria-controls={`portfolio-customers-${member.id}`}
                  aria-label={`${(portfolioOverrides[member.id] ?? settings.expandPortfolios) ? "Hide" : "Show"} customers for ${member.name}`}
                  disabled={isGeneratingReport}
                  onClick={() => setPortfolioOverrides((current) => ({ ...current, [member.id]: !(current[member.id] ?? settings.expandPortfolios) }))}
                >{(portfolioOverrides[member.id] ?? settings.expandPortfolios) ? "Hide" : "Show"} customers ({assigned.length}) <ChevronDown size={14} aria-hidden="true" /></button>
              </div>
              <div className="assignment-control">
                <label className="field-label" htmlFor={`assign-${member.id}`}>Align a Customer</label>
                <div className="select-shell">
                  <select
                    id={`assign-${member.id}`}
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        setAlignmentType("permanent");
                        setCoverageForMemberId("");
                        setPendingAlignment({ customerId: event.target.value, memberId: member.id });
                      }
                    }}
                  >
                    <option value="">Choose a customer…</option>
                    {customers.filter((customer) => customer.memberId !== member.id).map((customer) =>
                      <option key={customer.id} value={customer.id}>{customer.name}</option>
                    )}
                  </select>
                </div>
              </div>
            </div>
            </div>

            <div id={`portfolio-customers-${member.id}`} className="portfolio-customers" hidden={!(portfolioOverrides[member.id] ?? settings.expandPortfolios)}>
            {assigned.map((customer) => {
              const tickets = customer.tickets[quarter] ?? 0;
              const monthlyTickets = quarterMonths(quarter).map((month) => ({ ...month, count: customer.ticketMonths?.[month.key] ?? 0 }));
              const ticketAxisMaximum = Math.max(2, ...monthlyTickets.map((month) => month.count));
              const ticketAxisMiddle = Math.ceil(ticketAxisMaximum / 2);
              return (
                <div className="customer" key={customer.id}>
                  <div className="customer-top">
                    <div className="customer-media">
                      <div className="customer-avatar" title={customer.name}>
                        {customer.image && (isOnline || customer.image.startsWith("data:") || customer.image.startsWith("/")) && <img src={customer.image} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
                        <span>{initials(customer.name)}</span>
                      </div>
                      <button
                        type="button"
                        className={`flag-button ${customer.flagged ? "flag-button-active" : ""}`}
                        aria-label={`${customer.flagged ? "Unflag" : "Flag"} ${customer.name} red`}
                        aria-pressed={Boolean(customer.flagged)}
                        title={customer.flagged ? "Clear red flag" : "Mark customer red"}
                        onClick={() => updateCustomer(customer.id, { flagged: !customer.flagged }, `${customer.name} ${customer.flagged ? "flag cleared" : "flagged red"}.`)}
                      ><img src="/flag.svg" alt="" /></button>
                    </div>
                    <div className="customer-identity">
                      <div className="customer-name-row">
                        <span className="customer-name">{customer.name}</span>
                        {renewalApproaching(customer.renewalDate, settings.renewalDays) && <span className="renewal-notice">Renewal approaching: {customer.renewalDate}</span>}
                      </div>
                      <div className="customer-salesforce"><a className="salesforce-link" href={salesforceSsoUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open Salesforce sign-in for ${customer.name}`} aria-disabled={!isOnline} title={isOnline ? "Open Salesforce sign-in in a new tab" : "Salesforce requires an internet connection"} onClick={(event) => { if (!isOnline) { event.preventDefault(); showFeedback("Salesforce requires an internet connection."); } }}>Salesforce <ExternalLink size={12} aria-hidden="true" /></a></div>
                      <span className="customer-subtitle">
                        {customer.alignmentType === "temporary" && customer.coverageForMemberId
                          ? `Temporary coverage for ${members.find((item) => item.id === customer.coverageForMemberId)?.name ?? "team member"}`
                          : "Active Engagement"}
                      </span>
                          {!!customer.programs?.length && <span className="program-summary">{customer.programs.join(" · ")}</span>}
                          {!!customer.supportPrograms?.length && <span className="program-summary">{customer.supportPrograms.join(" · ")}</span>}
                    </div>
                        <div className="customer-actions">
                          <button type="button" className="icon-button" aria-label={`Move ${customer.name}`} title="Move to another team member" onClick={() => openMoveCustomer(customer)}><img src="/move.svg" alt="" /></button>
                          <button type="button" className="icon-button" aria-label={`Delete ${customer.name}`} title={`Delete ${customer.name}`} onClick={() => { setDeleteConfirmation(""); setDeleteRequest({ type: "customer", id: customer.id }); }}><img src="/trash.svg" alt="" /></button>
                    </div>
                  </div>
                      <div className="temperature-control">
                        <span className="temperature-value">{customer.temperature}<small>/10</small></span>
                        <div className="temperature-rail">
                          <span className="temperature-end cool">COOL</span>
                          <input
                            className="temp-slider"
                            type="range"
                            min="1"
                            max="10"
                            value={customer.temperature}
                            aria-label={`${customer.name} temperature`}
                            aria-valuetext={`${customer.temperature} out of 10`}
                            onChange={(event) => updateCustomer(customer.id, { temperature: Number(event.target.value) })}
                          />
                          <span className="temperature-end hot">HOT</span>
                        </div>
                      </div>
                  <div className="ticket-scale-field">
                    <div className="scale-heading">
                      <span className="field-label">Tickets by month</span>
                      <output>Total: {tickets}</output>
                    </div>
                    <p className="field-hint">Monthly counts from dated CSV rows and manual entries.</p>
                    <div className="monthly-ticket-chart" role="img" aria-label={`${customer.name} monthly tickets in ${quarter}: ${monthlyTickets.map((month) => `${month.label} ${month.count}`).join(", ")}`}>
                      <div className="monthly-ticket-axis" aria-hidden="true">
                        <span className="monthly-ticket-axis-title">Tickets</span>
                        <span className="monthly-ticket-tick top">{ticketAxisMaximum}</span>
                        <span className="monthly-ticket-tick middle">{ticketAxisMiddle}</span>
                        <span className="monthly-ticket-tick bottom">0</span>
                      </div>
                      <div className="monthly-ticket-plot">
                        <div className="monthly-ticket-gridlines" aria-hidden="true"><i /><i /><i /></div>
                        {monthlyTickets.map((month) => {
                          const barHeight = (month.count / ticketAxisMaximum) * 68;
                          return (
                            <div className="monthly-ticket-column" key={month.key}>
                              <output className="monthly-ticket-value" style={{ bottom: `calc(22px + ${barHeight}px + 3px)` }}>{month.count}</output>
                              <span className={`monthly-ticket-bar ${month.count ? "" : "empty"}`} style={{ height: `${barHeight}px` }} />
                              <span className="monthly-ticket-month">{month.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <p className="field-hint ticket-points">{ticketPoints(tickets, settings)} workload pts</p>
                  </div>
                </div>
              );
            })}
            {assigned.length === 0 && <p className="portfolio-empty">No customers aligned.</p>}
            </div>

          </article>
        ))}
      </section>

      {settingsOpen && (
        <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
          <form className="action-modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onSubmit={(event) => {
            event.preventDefault();
            if (!validSettings(settingsDraft)) return;
            const userId = authenticationRequired ? authSession?.user.id : legacyDataOwnerId;
            try {
              localStorage.setItem(userId ? `capacity-settings:${userId}` : "capacity-settings", JSON.stringify(settingsDraft));
              if (settingsDraft.expandPortfolios !== settings.expandPortfolios) setPortfolioOverrides({});
              setSettings(settingsDraft);
              setSettingsOpen(false);
              showFeedback("Dashboard settings saved.");
            } catch {
              showFeedback("Could not save dashboard settings in this browser.");
            }
          }}>
            <span className="eyebrow">PREFERENCES</span>
            <h2 id="settings-title">Settings</h2>
            <fieldset className="settings-group"><legend>Theme</legend>
              <div className="settings-colors">
                <label htmlFor="settings-accent">Accent color <input id="settings-accent" type="color" value={settingsDraft.accentColor} onChange={(event) => setSettingsDraft((current) => ({ ...current, accentColor: event.target.value }))} /></label>
                <label htmlFor="settings-background">Background color <input id="settings-background" type="color" value={settingsDraft.backgroundColor} onChange={(event) => setSettingsDraft((current) => ({ ...current, backgroundColor: event.target.value }))} /></label>
              </div>
            </fieldset>
            <fieldset className="settings-group"><legend>Planning rules</legend>
              <div className="settings-grid">
                <NumberSetting id="settings-capacity" label="Capacity points per member" value={settingsDraft.capacityPoints} min={1} max={100} onChange={(value) => setSettingsDraft((current) => ({ ...current, capacityPoints: value }))} />
                <NumberSetting id="settings-estimate-min" label="Customer estimate minimum points" value={settingsDraft.estimateMinPoints} min={1} max={100} onChange={(value) => setSettingsDraft((current) => ({ ...current, estimateMinPoints: value }))} />
                <NumberSetting id="settings-estimate-max" label="Customer estimate maximum points" value={settingsDraft.estimateMaxPoints} min={1} max={100} onChange={(value) => setSettingsDraft((current) => ({ ...current, estimateMaxPoints: value }))} />
                <NumberSetting id="settings-session-point" label="Session point after hours" value={settingsDraft.sessionPointAfter} min={0} max={100} onChange={(value) => setSettingsDraft((current) => ({ ...current, sessionPointAfter: value }))} />
                <NumberSetting id="settings-session-goal" label="Session goal (hours)" value={settingsDraft.sessionGoal} min={1} max={100} onChange={(value) => setSettingsDraft((current) => ({ ...current, sessionGoal: value }))} />
                <NumberSetting id="settings-renewal" label="Renewal warning (days)" value={settingsDraft.renewalDays} min={1} max={365} onChange={(value) => setSettingsDraft((current) => ({ ...current, renewalDays: value }))} />
                <NumberSetting id="settings-ticket-two" label="2 points starting at tickets" value={settingsDraft.ticketTwoStarts} min={2} max={9998} onChange={(value) => setSettingsDraft((current) => ({ ...current, ticketTwoStarts: value }))} />
                <NumberSetting id="settings-ticket-three" label="3 points starting at tickets" value={settingsDraft.ticketThreeStarts} min={3} max={9999} onChange={(value) => setSettingsDraft((current) => ({ ...current, ticketThreeStarts: value }))} />
                <NumberSetting id="settings-ticket-four" label="4 points starting at tickets" value={settingsDraft.ticketFourStarts} min={4} max={10000} onChange={(value) => setSettingsDraft((current) => ({ ...current, ticketFourStarts: value }))} />
              </div>
              <p className="field-hint">Ticket thresholds must increase; zero tickets remain zero points.</p>
            </fieldset>
            <label className="settings-checkbox"><input type="checkbox" checked={settingsDraft.expandPortfolios} onChange={(event) => setSettingsDraft((current) => ({ ...current, expandPortfolios: event.target.checked }))} /> Expand customer portfolios by default</label>
            {!validSettings(settingsDraft) && <p className="settings-error" role="alert">Enter values within the allowed ranges, use increasing ticket thresholds, and keep the estimate minimum at or below its maximum.</p>}
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setSettingsDraft({ ...defaultSettings })}>Reset defaults</button><button type="button" className="cancel-button" onClick={() => setSettingsOpen(false)}>Cancel</button><button type="submit" className="confirm-button" disabled={!validSettings(settingsDraft)}>Save settings</button></div>
          </form>
        </div>
      )}

      {activeDialog === "move-customer" && (
        <div className="modal-backdrop">
          <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="move-customer-title" onSubmit={(event) => { event.preventDefault(); submitMoveCustomer(); }}>
            <span className="eyebrow">CUSTOMER ALIGNMENT</span>
            <h2 id="move-customer-title">Move customer</h2>
            <p className="modal-description">Choose the team member who should own {customers.find((customer) => customer.id === movingCustomerId)?.name ?? "this customer"}.</p>
            <label className="field-label" htmlFor="move-customer-member">Team member</label>
            <div className="select-shell"><select id="move-customer-member" required value={moveToMemberId} onChange={(event) => setMoveToMemberId(event.target.value)}>
              <option value="">Choose a team member…</option>
              {members.filter((member) => member.id !== customers.find((customer) => customer.id === movingCustomerId)?.memberId).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></div>
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Cancel</button><button type="submit" className="confirm-button" disabled={!moveToMemberId}>Move customer</button></div>
          </form>
        </div>
      )}

      {activeDialog === "manual-ticket" && (
        <div className="modal-backdrop">
          <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="manual-ticket-title" onSubmit={(event) => { event.preventDefault(); submitManualTicket(); }}>
            <span className="eyebrow">MANUAL ENTRY</span>
            <h2 id="manual-ticket-title">Add ticket count</h2>
            <p className="modal-description">Add ticket counts for months in {quarter}.</p>
            <label className="field-label" htmlFor="manual-ticket-member">Team member</label>
            <div className="select-shell"><select id="manual-ticket-member" required value={manualTicketMemberId} onChange={(event) => {
              const memberId = event.target.value;
              setManualTicketMemberId(memberId);
              setManualTicketCustomerId("");
            }}>
              <option value="">Choose a team member…</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></div>
            <label className="field-label" htmlFor="manual-ticket-customer">Customer</label>
            <div className="select-shell"><select id="manual-ticket-customer" required value={manualTicketCustomerId} onChange={(event) => setManualTicketCustomerId(event.target.value)}>
              <option value="">Choose an assigned customer…</option>
              {customers.filter((customer) => customer.memberId === manualTicketMemberId).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
            </select></div>
            {manualTicketEntries.map((entry, index) => <div className="ticket-entry-row" key={index}>
              <div><label className="field-label" htmlFor={`manual-ticket-count-${index}`}>Ticket count</label><input id={`manual-ticket-count-${index}`} type="number" min="1" step="1" required value={entry.count} onChange={(event) => setManualTicketEntries((entries) => entries.map((item, itemIndex) => itemIndex === index ? { ...item, count: event.target.value } : item))} placeholder="Enter value" /></div>
              <div><label className="field-label" htmlFor={`manual-ticket-month-${index}`}>Month</label><input id={`manual-ticket-month-${index}`} type="month" min={quarterMonths(quarter)[0]?.key} max={quarterMonths(quarter)[2]?.key} required value={entry.month} onChange={(event) => setManualTicketEntries((entries) => entries.map((item, itemIndex) => itemIndex === index ? { ...item, month: event.target.value } : item))} /></div>
              {manualTicketEntries.length > 1 && <button type="button" className="icon-button" aria-label={`Remove ticket entry ${index + 1}`} title="Remove ticket entry" onClick={() => setManualTicketEntries((entries) => entries.filter((_, itemIndex) => itemIndex !== index))}><img src="/trash.svg" alt="" /></button>}
            </div>)}
            <button type="button" className="cancel-button add-ticket-entry" onClick={() => setManualTicketEntries((entries) => [...entries, { month: "", count: "" }])}>+ Add another count</button>
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Cancel</button><button type="submit" className="confirm-button">Add tickets</button></div>
          </form>
        </div>
      )}

      {activeDialog === "manual-hours" && (
        <div className="modal-backdrop">
          <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="manual-hours-title" onSubmit={(event) => { event.preventDefault(); submitManualHours(); }}>
            <span className="eyebrow">MANUAL ENTRY</span>
            <h2 id="manual-hours-title">Add session hours</h2>
            <p className="modal-description">Hours are added to the selected member's current quarter total, up to 100 hours.</p>
            <label className="field-label" htmlFor="manual-hours-member">Team member</label>
            <div className="select-shell"><select id="manual-hours-member" required value={manualHoursMemberId} onChange={(event) => setManualHoursMemberId(event.target.value)}>
              <option value="">Choose a team member…</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></div>
            <label className="field-label" htmlFor="manual-hours-count">Hours to add</label>
            <input id="manual-hours-count" type="number" min="1" step="1" required value={manualHoursCount} onChange={(event) => setManualHoursCount(event.target.value)} />
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Cancel</button><button type="submit" className="confirm-button">Add hours</button></div>
          </form>
        </div>
      )}

      {activeDialog === "add-member" && (
        <div className="modal-backdrop">
          <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="add-member-title" onSubmit={(event) => {
            event.preventDefault();
            if (!newMember.trim() || !usStates.includes(newMemberState) || !newMemberTimezone) return;
            if (editingMemberId) {
              setMembers((all) => all.map((member) => member.id === editingMemberId ? { ...member, name: newMember.trim(), state: newMemberState, timezone: newMemberTimezone } : member));
            } else setMembers((all) => [{
              id: `m${Date.now()}`, name: newMember.trim(), role: "Designated Support Engineer", state: newMemberState, timezone: newMemberTimezone,
              quarterlyHours: { [quarter]: 0 },
            }, ...all]);
            setActiveDialog(null);
            if (editingMemberId) setListDialog("members");
            showFeedback(`${newMember.trim()} ${editingMemberId ? "updated" : "added to the roster"}.`);
          }}>
            <span className="eyebrow">ROSTER</span>
            <h2 id="add-member-title">{editingMemberId ? "Edit team member" : "Add team member"}</h2>
            {!editingMemberId && <p className="modal-description">New members appear at the top of the team board.</p>}
            <label className="field-label" htmlFor="new-member-name">Name</label>
            <input id="new-member-name" required value={newMember} onChange={(event) => setNewMember(event.target.value)} />
            <label className="field-label" htmlFor="new-member-state">State</label>
            <div className="select-shell"><select id="new-member-state" required value={newMemberState} onChange={(event) => setNewMemberState(event.target.value)}>
              <option value="">Choose a state…</option>
              {usStates.map((state) => <option key={state} value={state}>{state}</option>)}
            </select></div>
            <TimezonePicker id="new-member-timezone" value={newMemberTimezone} onChange={setNewMemberTimezone} />
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => { setActiveDialog(null); if (editingMemberId) setListDialog("members"); }}>Cancel</button><button type="submit" className="confirm-button">{editingMemberId ? "Save changes" : "Add member"}</button></div>
          </form>
        </div>
      )}

      {activeDialog === "add-customer" && (
        <div className="modal-backdrop">
          <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="add-customer-title" onSubmit={(event) => {
            event.preventDefault();
            if (!newCustomer.trim()) return;
            if (editingCustomerId) {
              setCustomers((all) => all.map((customer) => customer.id === editingCustomerId ? { ...customer, name: newCustomer.trim(), image: newCustomerImage, programs: newCustomerPrograms, renewalDate: newCustomerRenewalDate || undefined } : customer));
            } else setCustomers((all) => [...all, {
              id: `c${Date.now()}`, name: newCustomer.trim(), image: newCustomerImage,
              memberId: "", temperature: 5, tickets: {}, programs: newCustomerPrograms,
              renewalDate: newCustomerRenewalDate || undefined,
            }]);
            setActiveDialog(null);
            setNewCustomerImage("");
            if (editingCustomerId) setListDialog("customers");
            showFeedback(`${newCustomer.trim()} ${editingCustomerId ? "updated" : "added to the portfolio"}.`);
          }}>
            <span className="eyebrow">PORTFOLIO</span>
            <h2 id="add-customer-title">{editingCustomerId ? "Edit customer" : "Add customer"}</h2>
            <div className="customer-create-details">
              <label className="customer-image-picker" title="Upload or change customer photo">
                <input type="file" accept="image/*" aria-label="Upload customer image" onChange={(event) => { void uploadCustomerImage(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
                <span className="customer-image-preview">
                  {newCustomerImage ? <img src={newCustomerImage} alt="Customer preview" /> : <span>{initials(newCustomer.trim() || "Customer")}</span>}
                  <span className="customer-image-overlay">{newCustomerImage ? "Change" : "Upload"}</span>
                </span>
                <span className="customer-image-caption">Photo (optional)</span>
              </label>
              <div className="customer-create-name">
                <label className="field-label" htmlFor="new-customer-name">Customer name</label>
                <input id="new-customer-name" required value={newCustomer} onChange={(event) => setNewCustomer(event.target.value)} />
              </div>
            </div>
            <label className="field-label" htmlFor="new-customer-renewal">Renewal date (optional)</label>
            <input id="new-customer-renewal" type="date" value={newCustomerRenewalDate} onChange={(event) => setNewCustomerRenewalDate(event.target.value)} />
            <fieldset className="program-options"><legend>Customer programs <span>Check all that apply</span></legend>
              {supportPrograms.map((program) => <label key={program}><input type="checkbox" checked={newCustomerPrograms.includes(program)} onChange={(event) => setNewCustomerPrograms((selected) => event.target.checked ? [...selected, program] : selected.filter((item) => item !== program))} />{program}</label>)}
            </fieldset>
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => { setActiveDialog(null); if (editingCustomerId) setListDialog("customers"); }}>Cancel</button><button type="submit" className="confirm-button">{editingCustomerId ? "Save changes" : "Add customer"}</button></div>
          </form>
        </div>
      )}

      {activeDialog === "report-options" && (
        <div className="modal-backdrop">
          <section className="action-modal report-options-modal" role="dialog" aria-modal="true" aria-labelledby="report-options-title">
            <span className="eyebrow">EMAIL REPORT</span>
            <h2 id="report-options-title">Choose report scope</h2>
            <p className="modal-description">Select the coverage for this report before generating its written updates and screenshots.</p>
            <fieldset className="report-scope-options">
              <legend>Report scope</legend>
              <label><input type="radio" name="report-scope" checked={reportScope === "team"} onChange={() => { setReportScope("team"); setReportMemberIds([]); }} /> Entire team</label>
              <label><input type="radio" name="report-scope" checked={reportScope === "single"} onChange={() => { setReportScope("single"); setReportMemberIds(members[0] ? [members[0].id] : []); }} /> Single team member</label>
              <label><input type="radio" name="report-scope" checked={reportScope === "several"} onChange={() => { setReportScope("several"); setReportMemberIds([]); }} /> Several separate member reports</label>
            </fieldset>
            {reportScope === "single" && (
              <div className="report-member-selector">
                <label className="field-label" htmlFor="report-single-member">Team member</label>
                <div className="select-shell"><select id="report-single-member" value={reportMemberIds[0] ?? ""} onChange={(event) => setReportMemberIds(event.target.value ? [event.target.value] : [])}>
                  <option value="">Choose a team member…</option>
                  {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select></div>
              </div>
            )}
            {reportScope === "several" && (
              <fieldset className="report-member-checklist">
                <legend>Select team members</legend>
                {members.map((member) => <label key={member.id}><input type="checkbox" checked={reportMemberIds.includes(member.id)} onChange={(event) => setReportMemberIds((selected) => event.target.checked ? [...selected, member.id] : selected.filter((id) => id !== member.id))} />{member.name}</label>)}
              </fieldset>
            )}
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Cancel</button><button type="button" className="confirm-button" disabled={reportScope !== "team" && !reportMemberIds.length} onClick={() => { setActiveDialog(null); void createEmailReport(); }}>Generate report</button></div>
          </section>
        </div>
      )}

      {activeDialog === "report" && emailReport && (
        <div className="modal-backdrop">
          <section className="action-modal report-modal" role="dialog" aria-modal="true" aria-labelledby="report-title">
            <span className="eyebrow">EMAIL REPORT</span>
            <h2 id="report-title">{emailReport.subject}</h2>
            <p className="modal-description">Review the professionally formatted email. Download the HTML report for its images, then attach it to the draft.</p>
            {reportScope === "several" ? (
              <div className="separate-reports-list">{emailReport.individualReports.map((report) => (
                <section key={report.name} className="separate-report-card">
                  <h3>{report.name}</h3>
                  <p className="individual-report-summary">{report.body.split("\n").filter(Boolean).slice(1, 4).join(" ")}</p>
                  <img className="individual-report-image" src={report.image} alt={`${report.name} dashboard tile`} />
                  <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => openIndividualEmailDraft(report)}>Open draft</button><button type="button" className="confirm-button" onClick={() => downloadIndividualReport(report)}>Download {report.name}</button>{connectedDrive && <button type="button" className="drive-save-button" disabled={isSavingReportToDrive || !isOnline} title={!isOnline ? "Cloud drive requires an internet connection" : undefined} onClick={() => saveIndividualReportToDrive(report)}>{isSavingReportToDrive ? "Saving…" : `Save to ${connectedDrive === "google" ? "Google Drive" : "OneDrive"}`}</button>}</div>
                </section>
              ))}</div>
            ) : (
              <iframe className="email-rich-preview" title="Formatted email report preview" srcDoc={reportScope === "single" ? emailReport.individualReports[0]?.emailHtml ?? emailReport.emailHtml : emailReport.emailHtml} sandbox="" />
            )}
            {emailReport.teamImage && <img className="report-team-image" src={emailReport.teamImage} alt="Consolidated team capacity dashboard" />}
            {reportScope !== "several" && <div className="report-member-previews">{emailReport.memberImages.map((item) => <figure key={item.name}><img src={item.image} alt={`${item.name} dashboard tile`} /><figcaption>{item.name}</figcaption></figure>)}</div>}
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Close</button><button type="button" className="cancel-button" onClick={openEmailDraft}>Email {emailReport.recipientEmail}</button><button type="button" className="confirm-button" onClick={downloadEmailReport}>Download report</button>{connectedDrive && <button type="button" className="drive-save-button" disabled={isSavingReportToDrive || !isOnline} title={!isOnline ? "Cloud drive requires an internet connection" : undefined} onClick={saveReportToDrive}>{isSavingReportToDrive ? "Saving…" : `Save to ${connectedDrive === "google" ? "Google Drive" : "OneDrive"}`}</button>}</div>
          </section>
        </div>
      )}

      {listDialog && (
        <div className="modal-backdrop">
          <section className="action-modal list-modal" role="dialog" aria-modal="true" aria-labelledby="list-title">
            <span className="eyebrow">DASHBOARD DIRECTORY</span>
            <h2 id="list-title">{listDialog === "members" ? "Team members" : "Customers"} <small>({listDialog === "members" ? members.length : customers.length})</small></h2>
            <ul>{listDialog === "members"
              ? members.map((member) => {
                const used = memberWorkloadPoints(member, customers, quarter, settings);
                const available = Math.max(0, Math.round((1 - used / settings.capacityPoints) * 100));
                const customerCount = customers.filter((customer) => customer.memberId === member.id).length;
                return <li key={member.id}><span><b className="member-directory-name"><span>{member.name}</span><small className="member-customer-count">{customerCount} {customerCount === 1 ? "customer" : "customers"}</small><small className="member-availability">{available}% available</small></b><small>{member.role} · {member.state ?? "State unknown"} · {timezoneForMember(member)}</small></span><div className="directory-actions"><button type="button" className="icon-button" aria-label={`Edit ${member.name}`} title={`Edit ${member.name}`} onClick={() => openEditMemberDialog(member)}><Pencil size={15} aria-hidden="true" /></button><button type="button" className="icon-button" aria-label={`Delete ${member.name}`} title={`Delete ${member.name}`} onClick={() => { setListDialog(null); setDeleteConfirmation(""); setDeleteRequest({ type: "member", id: member.id }); }}><img src="/trash.svg" alt="" /></button></div></li>;
              })
              : customers.map((customer) => <li key={customer.id}><span><b className="directory-customer-name">{customer.flagged && <img src="/flag.svg" alt="Flagged red" />} {customer.name}</b><small>{members.find((member) => member.id === customer.memberId)?.name ?? "Unassigned"}</small></span><div className="directory-actions"><button type="button" className="icon-button" aria-label={`Edit ${customer.name}`} title={`Edit ${customer.name}`} onClick={() => openEditCustomerDialog(customer)}><Pencil size={15} aria-hidden="true" /></button><button type="button" className="icon-button" aria-label={`Delete ${customer.name}`} title={`Delete ${customer.name}`} onClick={() => { setListDialog(null); setDeleteConfirmation(""); setDeleteRequest({ type: "customer", id: customer.id }); }}><img src="/trash.svg" alt="" /></button></div></li>)
            }</ul>
            <div className="modal-actions"><button type="button" className="confirm-button" onClick={() => setListDialog(null)}>Close</button></div>
          </section>
        </div>
      )}

      {mapOpen && (
        <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setMapOpen(false); }}>
          <section className="action-modal map-modal" role="dialog" aria-modal="true" aria-labelledby="map-title" onClick={(event) => event.stopPropagation()}>
            <span className="eyebrow">GLOBAL COVERAGE</span>
            <h2 id="map-title">Team member locations</h2>
            <div className="map-legend"><span><i className="map-legend-dot team" /> Team members</span><span><i className="map-legend-dot capacity" /> Availability above each pin</span></div>
            {isOnline ? <div ref={mapContainerRef} className="team-map-canvas" aria-label="Map showing team member locations" /> : <p className="auth-message" role="status">The map requires an internet connection.</p>}
            <p className="field-hint">Pins mark each member's state; connectors separate nearby pins. Customer accounts are not shown on this map.</p>
            <div className="modal-actions"><button type="button" className="confirm-button" onClick={() => setMapOpen(false)}>Close map</button></div>
          </section>
        </div>
      )}

      {deleteRequest && (
        <div className="modal-backdrop">
          <form className="action-modal delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title" onSubmit={(event) => { event.preventDefault(); confirmDelete(); }}>
            <span className="eyebrow">PROTECTED ACTION</span>
            <h2 id="delete-title">Delete {deleteRequest.type}?</h2>
            <p className="modal-description">{deleteRequest.type === "member" ? "Their customer assignments will be left unassigned." : "This customer and its stored ticket history will be removed."} Type <b>delete</b> to confirm.</p>
            <label className="field-label" htmlFor="delete-confirmation">Confirmation word</label>
            <input id="delete-confirmation" autoComplete="off" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} />
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setDeleteRequest(null)}>Cancel</button><button type="submit" className="danger-button" disabled={deleteConfirmation.trim().toLowerCase() !== "delete"}>Delete permanently</button></div>
          </form>
        </div>
      )}

      {pendingAlignment && (
        <div className="modal-backdrop">
          <section className="alignment-modal" role="dialog" aria-modal="true" aria-labelledby="alignment-title">
            <span className="eyebrow">CUSTOMER ALIGNMENT</span>
            <h2 id="alignment-title">Confirm alignment</h2>
            <p className="modal-description">
              Align {customers.find((item) => item.id === pendingAlignment.customerId)?.name ?? "this customer"} with {members.find((item) => item.id === pendingAlignment.memberId)?.name ?? "this team member"}.
              Choose whether the alignment is permanent or temporary coverage.
            </p>
            <fieldset className="alignment-options">
              <legend>Alignment type</legend>
              <label><input type="radio" name="alignment-type" value="permanent" checked={alignmentType === "permanent"} onChange={() => setAlignmentType("permanent")} /> Permanent</label>
              <label><input type="radio" name="alignment-type" value="temporary" checked={alignmentType === "temporary"} onChange={() => setAlignmentType("temporary")} /> Temporary Coverage</label>
            </fieldset>
            {alignmentType === "temporary" && (
              <div className="coverage-field">
                <label className="field-label" htmlFor="coverage-for">Coverage is for</label>
                <p className="field-hint">Choose the team member receiving temporary coverage.</p>
                <div className="select-shell">
                  <select id="coverage-for" value={coverageForMemberId} onChange={(event) => setCoverageForMemberId(event.target.value)}>
                    <option value="">Choose a team member…</option>
                    {members.filter((item) => item.id !== pendingAlignment.memberId).map((item) =>
                      <option key={item.id} value={item.id}>{item.name}</option>
                    )}
                  </select>
                </div>
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="cancel-button" onClick={() => setPendingAlignment(null)}>Cancel</button>
              <button
                type="button"
                className="confirm-button"
                disabled={alignmentType === "temporary" && !coverageForMemberId}
                onClick={confirmAlignment}
              >Confirm alignment</button>
            </div>
          </section>
        </div>
      )}
      {actionFeedback && <div className="action-feedback" role="status" aria-live="polite"><img src="/green-check.svg" alt="" />{actionFeedback}</div>}
      <footer className="app-footer"><span>ALIGNMENT HUB</span><span>Changes are saved in this browser.</span></footer>
    </main>
  );
}