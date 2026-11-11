import { useEffect, useState } from "react";
import { useRef } from "react";
import type { CSSProperties } from "react";
import { toPng } from "html-to-image";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";

type Member = {
  id: string;
  name: string;
  role: string;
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
  alignmentType?: AlignmentType;
  coverageForMemberId?: string;
  programs?: string[];
  supportPrograms?: string[];
  backupCoverageTimezone?: string;
  flagged?: boolean;
};

type ActionDialog = "manual-ticket" | "manual-hours" | "add-member" | "add-customer" | "report-options" | "report" | null;
type ListDialog = "members" | "customers" | null;
type DeleteRequest = { type: "member" | "customer"; id: string } | null;
type ReportScope = "team" | "single" | "several";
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
  body: string;
  html: string;
  emailHtml: string;
  teamImage: string;
  memberImages: { name: string; image: string }[];
  individualReports: IndividualReport[];
};

const now = new Date();
const currentQuarter = `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
const quarters = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]
  .flatMap((year) => [1, 2, 3, 4].map((q) => `${year}-Q${q}`));
const supportPrograms = [
  "Legacy Gold SLA",
  "Legacy Platinum SLA",
  "Base SLO",
  "Advanced SLO",
  "Platinum SLO",
];
const alignmentPrograms = [
  "Legacy Designated Support Engineer (DSE)",
  "Advanced Support Focal (ASF)",
  "Platinum Support Experience Engineer (PSEE)",
  "Backup Coverage",
];

function getTimeZones() {
  return [
    "UTC",
    "Africa/Johannesburg",
    "America/Anchorage",
    "America/Los_Angeles",
    "America/Denver",
    "America/Chicago",
    "America/New_York",
    "America/Toronto",
    "America/Sao_Paulo",
    "Europe/London",
    "Europe/Paris",
    "Europe/Berlin",
    "Europe/Helsinki",
    "Europe/Istanbul",
    "Asia/Dubai",
    "Asia/Riyadh",
    "Asia/Karachi",
    "Asia/Kolkata",
    "Asia/Singapore",
    "Asia/Hong_Kong",
    "Asia/Shanghai",
    "Asia/Seoul",
    "Asia/Tokyo",
    "Australia/Perth",
    "Australia/Sydney",
    "Pacific/Auckland",
  ];
}

const timeZones = getTimeZones();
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
};

function coordinatesForTimezone(timezone?: string): [number, number] {
  return timezoneCoordinates[timezone ?? "UTC"] ?? timezoneCoordinates.UTC;
}

const initialMembers: Member[] = [
  { id: "m1", name: "Amanda", role: "Designated Support Engineer", timezone: "America/Los_Angeles", quarterlyHours: { [currentQuarter]: 82 } },
  { id: "m2", name: "Julie", role: "Designated Support Engineer", timezone: "America/Los_Angeles", quarterlyHours: { [currentQuarter]: 76 } },
  { id: "m3", name: "Misti", role: "Designated Support Engineer", timezone: "America/Chicago", quarterlyHours: { [currentQuarter]: 88 } },
  { id: "m4", name: "Sam", role: "Designated Support Engineer", timezone: "America/New_York", quarterlyHours: { [currentQuarter]: 64 } },
  { id: "m5", name: "Darrell", role: "Designated Support Engineer", timezone: "Europe/London", quarterlyHours: { [currentQuarter]: 92 } },
];

const initialCustomers: Customer[] = [
  { id: "c1", name: "Bank", image: "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=240&q=85", memberId: "m1", temperature: 4, tickets: { [currentQuarter]: 12 }, programs: [] },
  { id: "c2", name: "Edu Institution", image: "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=240&q=85", memberId: "m2", temperature: 6, tickets: { [currentQuarter]: 24 }, programs: [] },
  { id: "c3", name: "Hospital", image: "https://images.unsplash.com/photo-1586773860418-d37222d8fce3?auto=format&fit=crop&w=240&q=85", memberId: "m3", temperature: 3, tickets: { [currentQuarter]: 7 }, programs: [] },
  { id: "c4", name: "Bigger Bank", image: "https://images.unsplash.com/photo-1444653614773-995cb1ef9efa?auto=format&fit=crop&w=240&q=85", memberId: "m4", temperature: 7, tickets: { [currentQuarter]: 18 }, programs: [] },
  { id: "c5", name: "Smaller Bank", image: "https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=240&q=85", memberId: "m5", temperature: 5, tickets: { [currentQuarter]: 9 }, programs: [] },
  { id: "c6", name: "Retail Store", image: "https://images.unsplash.com/photo-1604719312566-8912e9c8a9a9?auto=format&fit=crop&w=240&q=85", memberId: "m1", temperature: 4, tickets: { [currentQuarter]: 15 }, programs: [] },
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

function loadMembers() {
  const saved = readSaved("capacity-members", initialMembers);
  const existingIds = new Set(saved.map((member) => member.id));
  const migrated = saved.map((member) => {
    const starter = initialMembers.find((item) => item.id === member.id);
    const quarterlyHours = Object.fromEntries(Object.entries(member.quarterlyHours ?? {}).map(([period, hours]) => [
      period,
      clampScaleValue(hours, 100),
    ]));
    return {
      ...member,
      ...(starter ? { name: starter.name } : {}),
      role: "Designated Support Engineer",
      timezone: member.timezone ?? starter?.timezone ?? "UTC",
      quarterlyHours,
    };
  });
  return [...migrated, ...initialMembers.filter((member) => !existingIds.has(member.id))];
}

function loadCustomers() {
  const saved = readSaved("capacity-customers", initialCustomers);
  const existingIds = new Set(saved.map((customer) => customer.id));
  const migrated = saved.map((customer) => {
    const starter = initialCustomers.find((item) => item.id === customer.id);
    return starter
      ? { ...customer, name: starter.name, image: customer.image || starter.image }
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

function ticketPoints(tickets: number) {
  if (tickets < 10) return 1;
  if (tickets < 20) return 2;
  if (tickets <= 30) return 3;
  return 4;
}

function memberWorkloadPoints(member: Member, customers: Customer[], quarter: string) {
  const sessionHourPoint = clampScaleValue(member.quarterlyHours[quarter] ?? 0, 100) > 50 ? 1 : 0;
  return customers
    .filter((customer) => customer.memberId === member.id)
    .reduce((sum, customer) => sum + ticketPoints(customer.tickets[quarter] ?? 0) + customer.temperature, sessionHourPoint);
}

function timezoneCapacitySummary(members: Member[], customers: Customer[], quarter: string) {
  const grouped = new Map<string, { members: number; availablePoints: number; totalPoints: number }>();
  for (const member of members) {
    const timezone = member.timezone ?? "UTC";
    const group = grouped.get(timezone) ?? { members: 0, availablePoints: 0, totalPoints: 0 };
    group.members++;
    group.totalPoints += 10;
    group.availablePoints += Math.max(0, 10 - memberWorkloadPoints(member, customers, quarter));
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
      <label className="field-label" htmlFor={id}>Search or select timezone</label>
      <div className="timezone-input-shell">
        <input
          id={id}
          type="text"
          list={`${id}-options`}
          value={value}
          required={required}
          autoComplete="off"
          placeholder="Type a city or timezone…"
          onChange={(event) => {
            const timezone = event.target.value;
            event.currentTarget.setCustomValidity(timezone && !timeZones.includes(timezone) ? "Choose a timezone from the suggested list." : "");
            onChange(timezone);
          }}
        />
        <span aria-hidden="true">⌄</span>
      </div>
      <datalist id={`${id}-options`}>
        {timeZones.map((timezone) => <option key={timezone} value={timezone} />)}
      </datalist>
      <span className="field-hint">Search the global timezone list as you type.</span>
    </div>
  );
}

export default function App() {
  const [members, setMembers] = useState<Member[]>(loadMembers);
  const [customers, setCustomers] = useState<Customer[]>(loadCustomers);
  const [quarter, setQuarter] = useState(currentQuarter);
  const [newMember, setNewMember] = useState("");
  const [newMemberTimezone, setNewMemberTimezone] = useState("");
  const [newCustomer, setNewCustomer] = useState("");
  const [newCustomerPrograms, setNewCustomerPrograms] = useState<string[]>([]);
  const [newCustomerImage, setNewCustomerImage] = useState("");
  const [activeDialog, setActiveDialog] = useState<ActionDialog>(null);
  const [listDialog, setListDialog] = useState<ListDialog>(null);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [manualTicketCount, setManualTicketCount] = useState("");
  const [manualTicketMemberId, setManualTicketMemberId] = useState("");
  const [manualTicketCustomerId, setManualTicketCustomerId] = useState("");
  const [manualHoursCount, setManualHoursCount] = useState("");
  const [manualHoursMemberId, setManualHoursMemberId] = useState("");
  const [emailReport, setEmailReport] = useState<ReportSnapshot | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportScope, setReportScope] = useState<ReportScope>("team");
  const [reportMemberIds, setReportMemberIds] = useState<string[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const [actionFeedback, setActionFeedback] = useState("");
  const [importNotice, setImportNotice] = useState("");
  const [pendingAlignment, setPendingAlignment] = useState<{ customerId: string; memberId: string } | null>(null);
  const [alignmentType, setAlignmentType] = useState<AlignmentType>("permanent");
  const [coverageForMemberId, setCoverageForMemberId] = useState("");
  const [selectedAlignmentPrograms, setSelectedAlignmentPrograms] = useState<string[]>([]);
  const [backupCoverageTimezone, setBackupCoverageTimezone] = useState("");
  const mapContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => localStorage.setItem("capacity-members", JSON.stringify(members)), [members]);
  useEffect(() => localStorage.setItem("capacity-customers", JSON.stringify(customers)), [customers]);
  useEffect(() => {
    if (!mapOpen || !mapContainerRef.current) return;
    const map = L.map(mapContainerRef.current, { worldCopyJump: true, minZoom: 0 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);
    const locations = new Map<string, number>();
    const markers = [
      ...members.map((member) => ({ name: member.name, detail: `Team member · ${member.timezone ?? "UTC"}`, timezone: member.timezone, kind: "team" })),
      ...customers.map((customer) => {
        const owner = members.find((member) => member.id === customer.memberId);
        const timezone = customer.backupCoverageTimezone ?? owner?.timezone ?? "UTC";
        return { name: customer.name, detail: `Customer · ${owner?.name ?? "Unassigned"} · ${timezone}`, timezone, kind: "customer" };
      }),
    ];
    for (const marker of markers) {
      const base = coordinatesForTimezone(marker.timezone);
      const locationKey = marker.timezone ?? "UTC";
      const occurrence = locations.get(locationKey) ?? 0;
      locations.set(locationKey, occurrence + 1);
      const angle = occurrence * 2.4;
      const radius = occurrence ? 5 + Math.sqrt(occurrence) * 4 : 0;
      const lat = base[0] + Math.sin(angle) * radius;
      const lng = base[1] + Math.cos(angle) * radius;
      const icon = L.divIcon({
        className: "team-map-leaflet-icon",
        html: `<span class="team-map-pin ${marker.kind}"><span>${escapeHtml(initials(marker.name))}</span></span>`,
        iconSize: [28, 38],
        iconAnchor: [14, 36],
      });
      const popup = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = marker.name;
      const detail = document.createElement("span");
      detail.textContent = marker.detail;
      popup.append(name, detail);
      L.marker([lat, lng], { icon, title: `${marker.name} · ${marker.kind}` }).addTo(map).bindPopup(popup);
    }
    for (const capacity of timezoneCapacitySummary(members, customers, quarter)) {
      L.circleMarker(coordinatesForTimezone(capacity.timezone), {
        radius: 5,
        color: capacity.percentage < 25 ? "#c6921d" : "#27835c",
        fillColor: capacity.percentage < 25 ? "#f2c65d" : "#59b987",
        fillOpacity: 0.9,
        weight: 2,
      }).addTo(map).bindTooltip(`${capacity.timezone}: ${capacity.availablePoints.toFixed(1)} pts available (${capacity.percentage}%)`, {
        sticky: true,
        direction: "right",
        offset: [8, -8],
        className: "timezone-capacity-tooltip",
      }).bindPopup(`${capacity.timezone}: ${capacity.availablePoints.toFixed(1)} pts available (${capacity.percentage}%) · ${capacity.members} team member${capacity.members === 1 ? "" : "s"}`);
    }
    map.fitWorld({ padding: [8, 8] });
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
    };
  }, [mapOpen, members, customers, quarter]);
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

    const headers = parseCsvLine(lines[0]).map((header) => header.trim().toLowerCase());
    const accountIndex = headers.indexOf("account name");
    const quarterIndex = headers.indexOf("quarter");

    if (accountIndex < 0) {
      setImportNotice("Ticket CSV needs an Account Name column.");
      return;
    }

    const increments = new Map<string, Record<string, number>>();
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
      const rowQuarter = cells[quarterIndex]?.trim() || quarter;
      const customerIncrements = increments.get(customer.id) ?? {};
      customerIncrements[rowQuarter] = (customerIncrements[rowQuarter] ?? 0) + 1;
      increments.set(customer.id, customerIncrements);
      importedRows++;
    }
    setCustomers((all) => all.map((customer) => {
      const customerIncrements = increments.get(customer.id);
      if (!customerIncrements) return customer;
      const tickets = { ...customer.tickets };
      for (const [rowQuarter, count] of Object.entries(customerIncrements)) {
        tickets[rowQuarter] = (tickets[rowQuarter] ?? 0) + count;
      }
      return {
        ...customer,
        tickets,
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
    if (selectedAlignmentPrograms.includes("Backup Coverage") && !timeZones.includes(backupCoverageTimezone)) return;
    updateCustomer(pendingAlignment.customerId, {
      memberId: pendingAlignment.memberId,
      alignmentType,
      coverageForMemberId: alignmentType === "temporary" ? coverageForMemberId : undefined,
      supportPrograms: selectedAlignmentPrograms,
      backupCoverageTimezone: selectedAlignmentPrograms.includes("Backup Coverage") ? backupCoverageTimezone : undefined,
    }, "Customer alignment saved.");
    setPendingAlignment(null);
  }

  function openManualTicketDialog() {
    const memberId = members[0]?.id ?? "";
    setManualTicketMemberId(memberId);
    setManualTicketCustomerId(customers.find((customer) => customer.memberId === memberId)?.id ?? "");
    setManualTicketCount("");
    setActiveDialog("manual-ticket");
  }

  function submitManualTicket() {
    const count = Number(manualTicketCount);
    const customer = customers.find((item) => item.id === manualTicketCustomerId && item.memberId === manualTicketMemberId);
    if (!customer || !Number.isInteger(count) || count < 1) return;
    updateCustomer(customer.id, {
      tickets: { ...customer.tickets, [quarter]: (customer.tickets[quarter] ?? 0) + count },
    }, `${count} ticket${count === 1 ? "" : "s"} added to ${customer.name}.`);
    setActiveDialog(null);
  }

  function openManualHoursDialog() {
    setManualHoursMemberId(members[0]?.id ?? "");
    setManualHoursCount("");
    setActiveDialog("manual-hours");
  }

  function openAddMemberDialog() {
    setNewMember("");
    setNewMemberTimezone("");
    setActiveDialog("add-member");
  }

  function openAddCustomerDialog() {
    setNewCustomer("");
    setNewCustomerPrograms([]);
    setNewCustomerImage("");
    setActiveDialog("add-customer");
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
    const used = memberWorkloadPoints(member, customers, quarter);
    return {
      member,
      assigned,
      used,
      available: Math.max(0, Math.round((1 - used / 10) * 100)),
      fill: Math.min(100, (used / 10) * 100),
      sessionHours: clampScaleValue(member.quarterlyHours[quarter] ?? 0, 100),
    };
  });

  const totalCapacityPoints = members.length * 10;
  const availableCapacityPoints = memberStats.reduce((sum, stats) => sum + Math.max(0, 10 - stats.used), 0);
  const availableCapacityPercent = totalCapacityPoints
    ? Math.round((availableCapacityPoints / totalCapacityPoints) * 100)
    : 0;
  const estimatedCustomersMin = Math.floor(availableCapacityPoints / 6);
  const estimatedCustomersMax = Math.floor(availableCapacityPoints / 3);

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
    setIsGeneratingReport(true);
    try {
      const options = {
        backgroundColor: "#ffffff",
        cacheBust: true,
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
      const reportAvailablePoints = targetStats.reduce((sum, stats) => sum + Math.max(0, 10 - stats.used), 0);
      const reportTotalPoints = targetStats.length * 10;
      const reportCapacityPercent = reportTotalPoints ? Math.round((reportAvailablePoints / reportTotalPoints) * 100) : 0;
      const reportEstimatedMin = Math.floor(reportAvailablePoints / 6);
      const reportEstimatedMax = Math.floor(reportAvailablePoints / 3);
      const memberUpdates = targetStats.map(({ member, assigned, used, available, sessionHours }) =>
        `${member.name} (${member.timezone ?? "UTC"}): ${assigned.length} customer${assigned.length === 1 ? "" : "s"}; ${sessionHours} session hours; ${used}/10 workload points; ${available}% capacity available${assigned.length ? `; accounts: ${assigned.map((customer) => `${customer.name} (${customer.tickets[quarter] ?? 0} tickets, temperature ${customer.temperature}/10${customer.flagged ? ", FLAGGED RED" : ""})`).join(", ")}` : ""}.`
      );
      const flaggedCustomers = reportCustomers.filter((customer) => customer.flagged).map((customer) => customer.name);
      const flaggedNote = `Flagged customers: ${flaggedCustomers.length ? flaggedCustomers.join(", ") : "None"}.`;
      const timezoneRowsSummary = timezoneCapacitySummary(reportMembers, reportCustomers, quarter);
      const timezoneNotes = timezoneRowsSummary.map((item) =>
        `${item.timezone}: ${item.availablePoints.toFixed(1)} of ${item.totalPoints} points available (${item.percentage}%, ${item.members} team member${item.members === 1 ? "" : "s"}).`
      );
      const reportTitle = reportScope === "team"
        ? `Team Capacity Report - ${quarter}`
        : reportScope === "single"
          ? `${targetStats[0].member.name} Capacity Report - ${quarter}`
          : `Selected Team Member Reports - ${quarter}`;
      const body = [
        reportTitle,
        `Available capacity: ${reportAvailablePoints.toFixed(1)} of ${reportTotalPoints} points (${reportCapacityPercent}%).`,
        `Estimated additional customers: ${reportEstimatedMin}-${reportEstimatedMax} (assuming 3-6 points per customer).`,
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
          const emailHtml = `<div style="max-width:720px;margin:0 auto;background:#fff;color:#25222a;font:14px/1.6 Arial,sans-serif;border:1px solid #e8e6eb"><div style="padding:28px 32px;background:#211b2b;color:#fff"><p style="margin:0 0 8px;color:#cbb8e2;font-size:11px;font-weight:bold;letter-spacing:1px">TEAM CAPACITY PLANNER</p><h1 style="margin:0;font-size:24px">${escapeHtml(reportTitle)}</h1><p style="margin:8px 0 0;color:#e3dce9">Quarterly workload and support coverage summary</p></div><div style="padding:24px 32px"><h2 style="margin:0 0 8px;font-size:17px">Capacity overview</h2><p style="margin:0 0 16px">${escapeHtml(`${reportAvailablePoints.toFixed(1)} of ${reportTotalPoints} team points available (${reportCapacityPercent}%). Estimated capacity for ${reportEstimatedMin}-${reportEstimatedMax} additional customers.`)}</p><h2 style="margin:20px 0 8px;font-size:17px">Capacity by timezone</h2><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr style="background:#f3eff8"><th style="padding:8px">Timezone</th><th style="padding:8px">Available</th><th style="padding:8px">Capacity</th><th style="padding:8px">Members</th></tr></thead><tbody>${timezoneRows}</tbody></table><h2 style="margin:20px 0 8px;font-size:17px">Team updates</h2>${memberUpdates.map((update) => `<p style="margin:8px 0;padding:10px 12px;border-left:3px solid #76549b;background:#f8f6fa">${escapeHtml(update)}</p>`).join("")}<p style="margin:18px 0 0;padding:10px 12px;border-radius:3px;background:${flaggedCustomers.length ? "#fff0ef" : "#f4f3f5"};color:${flaggedCustomers.length ? "#a32828" : "#716d78"};font-weight:bold">${escapeHtml(flaggedNote)}</p><p style="margin:18px 0 0;color:#716d78;font-size:12px">The attached HTML report includes the selected team member images${reportScope === "team" ? " and consolidated team screenshot" : ""}.</p></div></div>`;
          const individualReports = targetStats.map((stats, index) => {
            const timezone = timezoneCapacitySummary([stats.member], reportCustomers, quarter)[0];
            const memberCustomers = reportCustomers.filter((customer) => customer.memberId === stats.member.id);
            const memberFlagged = memberCustomers.filter((customer) => customer.flagged).map((customer) => customer.name);
            const memberFlaggedNote = `Flagged customers: ${memberFlagged.length ? memberFlagged.join(", ") : "None"}.`;
            const subject = `${stats.member.name} Capacity Report - ${quarter}`;
            const update = memberUpdates[index];
            const memberEmailHtml = `<div style="max-width:720px;margin:0 auto;background:#fff;color:#25222a;font:14px/1.6 Arial,sans-serif;border:1px solid #e8e6eb"><div style="padding:28px 32px;background:#211b2b;color:#fff"><p style="margin:0 0 8px;color:#cbb8e2;font-size:11px;font-weight:bold;letter-spacing:1px">TEAM CAPACITY PLANNER</p><h1 style="margin:0;font-size:24px">${escapeHtml(subject)}</h1><p style="margin:8px 0 0;color:#e3dce9">Quarterly support capacity update</p></div><div style="padding:24px 32px"><h2 style="margin:0 0 8px;font-size:17px">Member update</h2><p style="padding:10px 12px;border-left:3px solid #76549b;background:#f8f6fa">${escapeHtml(update)}</p><h2 style="margin:20px 0 8px;font-size:17px">Timezone capacity</h2><p>${escapeHtml(`${timezone.timezone}: ${timezone.availablePoints.toFixed(1)} of ${timezone.totalPoints} points available (${timezone.percentage}%).`)}</p><p style="margin-top:18px;padding:10px 12px;background:${memberFlagged.length ? "#fff0ef" : "#f4f3f5"};color:${memberFlagged.length ? "#a32828" : "#716d78"};font-weight:bold">${escapeHtml(memberFlaggedNote)}</p><p style="margin-top:18px;color:#716d78;font-size:12px">The attached HTML report contains ${escapeHtml(stats.member.name)}'s dashboard tile.</p></div></div>`;
            const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:24px;background:#f7f6f8;font:14px/1.6 Arial,sans-serif">${memberEmailHtml}<img src="${memberImages[index].image}" alt="${escapeHtml(stats.member.name)} capacity tile" style="display:block;width:100%;max-width:720px;height:auto;margin:20px auto"></body></html>`;
            return { name: stats.member.name, subject, body: `${subject}\n\n${update}\n${timezone.timezone}: ${timezone.availablePoints.toFixed(1)} of ${timezone.totalPoints} points available (${timezone.percentage}%).\n${memberFlaggedNote}\n\nDownload the HTML report and attach it to the email.`, html, emailHtml: memberEmailHtml, image: memberImages[index].image };
          });
      const html = `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(reportTitle)}</title>
<style>body{margin:0;padding:32px;background:#f7f6f8;color:#17151b;font:15px/1.5 Arial,sans-serif}.report{max-width:1100px;margin:auto}.summary,.member{margin:18px 0;padding:20px;background:#fff;border:1px solid #e8e6eb}.summary img,.member img{display:block;width:100%;height:auto;margin-top:12px}.members{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}.member{margin:0}.member h2{margin:0;font-size:18px}.member p{font-size:13px}</style></head>
        <body><main class="report"><h1>${escapeHtml(reportTitle)}</h1>
        ${teamImage ? `<section class="summary"><h2>Team capacity</h2><p>${escapeHtml(`${availableCapacityPoints.toFixed(1)} of ${totalCapacityPoints} points available (${availableCapacityPercent}%). Estimated ${estimatedCustomersMin}-${estimatedCustomersMax} additional customers at 3-6 points each.`)}</p><p>${escapeHtml(flaggedNote)}</p><img src="${teamImage}" alt="Consolidated team capacity dashboard"></section>` : `<section class="summary"><h2>Timezone capacity</h2><p>${escapeHtml(timezoneNotes.join(" "))}</p><p>${escapeHtml(flaggedNote)}</p></section>`}
<div class="members">${memberSections}</div></main></body></html>`;
          setEmailReport({ subject: reportTitle, body, html, emailHtml, teamImage, memberImages, individualReports });
      setActiveDialog("report");
      showFeedback("Email report generated with team and member images.");
    } catch {
      showFeedback("Could not capture the dashboard images. Please retry after images finish loading.");
    } finally {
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
    window.location.href = `mailto:?subject=${encodeURIComponent(emailReport.subject)}&body=${encodeURIComponent(emailReport.body)}`;
  }

  function openIndividualEmailDraft(report: IndividualReport) {
    window.location.href = `mailto:?subject=${encodeURIComponent(report.subject)}&body=${encodeURIComponent(report.body)}`;
  }

  return (
    <main className="app">
      <header className="app-header">
        <div className="brand-mark"><img src="/capacity-scale.svg" alt="" /></div>
        <div className="header-copy">
          <span className="eyebrow">OPERATIONS / CAPACITY</span>
          <h1>Team capacity</h1>
          <p>Quarterly workload, ownership, and customer temperature.</p>
        </div>
        <section className="capacity-insight" aria-label="Team capacity forecast">
          <div className="capacity-insight-heading">
            <span>AVAILABLE TEAM CAPACITY</span>
            <div className="capacity-actions">
              <button type="button" className="map-launch" aria-label="Open team and customer map" title="Open global team and customer map" onClick={() => setMapOpen(true)}>
                <img src="/map-pin.svg" alt="" />
              </button>
              <strong>{availableCapacityPoints.toFixed(1)} <small>/ {totalCapacityPoints} pts</small></strong>
              <span className={`capacity-percent ${availableCapacityPercent < 25 ? "capacity-percent-caution" : "capacity-percent-good"}`}>{availableCapacityPercent}% available</span>
            </div>
          </div>
          <div className="capacity-insight-track" role="meter" aria-label="Available team capacity" aria-valuemin={0} aria-valuemax={Math.max(totalCapacityPoints, 1)} aria-valuenow={availableCapacityPoints}>
            <span style={{ width: `${availableCapacityPercent}%` }} />
          </div>
          <p>Estimated room for <b>{estimatedCustomersMin}–{estimatedCustomersMax} customers</b><span>at 3–6 pts each</span></p>
        </section>
        <div className="quarter-control">
          <label htmlFor="planning-quarter">Planning quarter</label>
          <p>Choose the period shown across the planner.</p>
          <div className="select-shell">
            <select id="planning-quarter" value={quarter} onChange={(event) => { setQuarter(event.target.value); showFeedback(`Dashboard updated to ${event.target.value}.`); }}>
              {quarters.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
        </div>
      </header>

      <section className="summary" aria-label="Quarter summary">
        <button type="button" className="summary-item summary-button" onClick={() => setListDialog("members")}><span className="eyebrow">TEAM MEMBERS</span><strong>{members.length}</strong><span className="summary-hint">View team list</span></button>
        <button type="button" className="summary-item summary-button" onClick={() => setListDialog("customers")}><span className="eyebrow">CUSTOMERS</span><strong>{customers.length}</strong><span className="summary-hint">View customer list</span></button>
        <div className="summary-item"><span className="eyebrow">ACTIVE QUARTER</span><strong>{quarter}</strong></div>
      </section>

      <section className="toolbar" aria-label="Planner tools">
        <div>
          <span className="eyebrow">PORTFOLIO LOAD</span>
          <p>Workload combines ticket points and customer temperature, measured against 10 points per person.</p>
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
            <div className="member-heading">
              <div className="member-profile">
                <span className={`available-percent ${available < 25 ? "available-percent-low" : "available-percent-good"}`}>{available}% available</span>
                <div
                  className="member-avatar"
                  style={{ backgroundImage: `linear-gradient(to top, rgba(111,70,166,.5) ${fill}%, transparent ${fill}%)` }}
                  title={`${Math.round(fill)}% capacity used, ${available}% available`}
                  aria-label={`${member.name}: ${Math.round(fill)}% capacity used`}
                >{initials(member.name)}</div>
              </div>
              <div className="member-info">
                <h3>{member.name}</h3>
                <span>{member.role}</span>
                <span className="member-timezone">{member.timezone ?? "UTC"}</span>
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

            <div className="capacity-summary">
              <div><span>Capacity used</span><strong>{used} <small>/ 10 pts</small></strong></div>
            </div>
            <div className="capacity-track" role="meter" aria-label={`${member.name} capacity used`} aria-valuemin={0} aria-valuemax={10} aria-valuenow={Math.min(used, 10)}>
              <span style={{ width: `${fill}%` }} />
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
                aria-valuetext={`${sessionHours} hours; 80-hour goal`}
                title="Session hours are set by the quarterly CSV import."
              >
                <span className="hours-progress" style={{ width: `${sessionHours}%` }} />
                <span className="goal-marker" tabIndex={0} aria-label="80-hour Key Performance Indicator goal" title="Key Performance Indicator: target 80 session hours per quarter.">
                  <span className="goal-tooltip">Key Performance Indicator: target 80 session hours per quarter.</span>
                </span>
              </div>
              <div className="scale-labels hours-labels"><span>0 hrs</span><span className="goal-label">80 hrs goal</span><span>100 hrs</span></div>
            </div>

            {assigned.map((customer) => {
              const tickets = customer.tickets[quarter] ?? 0;
              const ticketScaleValue = clampScaleValue(tickets, 30);
              const ticketLabel = tickets >= 30 ? "30+" : String(tickets);
              return (
                <div className="customer" key={customer.id}>
                  <div className="customer-top">
                    <div className="customer-media">
                      <div className="customer-avatar" title={customer.name}>
                        {customer.image && <img src={customer.image} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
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
                      <span className="customer-name">{customer.name}</span>
                      <span className="customer-subtitle">
                        {customer.alignmentType === "temporary" && customer.coverageForMemberId
                          ? `Temporary coverage for ${members.find((item) => item.id === customer.coverageForMemberId)?.name ?? "team member"}`
                          : "Active Engagement"}
                      </span>
                          {!!customer.programs?.length && <span className="program-summary">{customer.programs.join(" · ")}</span>}
                          {!!customer.supportPrograms?.length && <span className="program-summary">{customer.supportPrograms.join(" · ")}</span>}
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
                  </div>
                  <div className="ticket-scale-field">
                    <div className="scale-heading">
                        <label className="field-label" htmlFor={`tickets-${customer.id}`}>Total tickets opened this quarter</label>
                      <output htmlFor={`tickets-${customer.id}`}>{ticketLabel}</output>
                    </div>
                    <div className="range-control ticket-range">
                      <input
                        id={`tickets-${customer.id}`}
                        className="measurement-slider"
                        type="range"
                        min="0"
                        max="30"
                        value={ticketScaleValue}
                        style={{ "--range-progress": `${(ticketScaleValue / 30) * 100}%` } as CSSProperties}
                        aria-label={`${customer.name} total tickets this quarter`}
                        aria-valuetext={tickets >= 30 ? "30 or more tickets" : `${tickets} tickets`}
                        onChange={(event) => updateCustomer(customer.id, {
                          tickets: { ...customer.tickets, [quarter]: Number(event.target.value) },
                        })}
                      />
                    </div>
                    <div className="scale-labels"><span>0</span><span>30+</span></div>
                    <p className="field-hint ticket-points">{ticketPoints(tickets)} workload pts</p>
                  </div>
                </div>
              );
            })}

            <div className="assignment-control">
              <label className="field-label" htmlFor={`assign-${member.id}`}>Align a Customer</label>
              <p className="field-hint">Select a customer to review its alignment.</p>
              <div className="select-shell">
                <select
                  id={`assign-${member.id}`}
                  value=""
                  onChange={(event) => {
                    if (event.target.value) {
                      setAlignmentType("permanent");
                      setCoverageForMemberId("");
                      const customer = customers.find((item) => item.id === event.target.value);
                      setSelectedAlignmentPrograms(customer?.supportPrograms ?? []);
                      setBackupCoverageTimezone(customer?.backupCoverageTimezone ?? "");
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
          </article>
        ))}
      </section>

      {activeDialog === "manual-ticket" && (
        <div className="modal-backdrop">
          <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="manual-ticket-title" onSubmit={(event) => { event.preventDefault(); submitManualTicket(); }}>
            <span className="eyebrow">MANUAL ENTRY</span>
            <h2 id="manual-ticket-title">Add ticket count</h2>
            <p className="modal-description">Enter one or more ticket IDs. Each unique ID adds one ticket to the selected customer's {quarter} total.</p>
            <label className="field-label" htmlFor="manual-ticket-member">Team member</label>
            <div className="select-shell"><select id="manual-ticket-member" required value={manualTicketMemberId} onChange={(event) => {
              const memberId = event.target.value;
              setManualTicketMemberId(memberId);
              setManualTicketCustomerId(customers.find((customer) => customer.memberId === memberId)?.id ?? "");
            }}>
              <option value="">Choose a team member…</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></div>
            <label className="field-label" htmlFor="manual-ticket-customer">Customer</label>
            <div className="select-shell"><select id="manual-ticket-customer" required value={manualTicketCustomerId} onChange={(event) => setManualTicketCustomerId(event.target.value)}>
              <option value="">Choose an assigned customer…</option>
              {customers.filter((customer) => customer.memberId === manualTicketMemberId).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
            </select></div>
            <label className="field-label" htmlFor="manual-ticket-count">Ticket count</label>
            <input id="manual-ticket-count" type="number" min="1" step="1" required value={manualTicketCount} onChange={(event) => setManualTicketCount(event.target.value)} placeholder="Enter value" />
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
            if (!newMember.trim() || !timeZones.includes(newMemberTimezone)) return;
            setMembers((all) => [{
              id: `m${Date.now()}`, name: newMember.trim(), role: "Designated Support Engineer", timezone: newMemberTimezone,
              quarterlyHours: { [quarter]: 0 },
            }, ...all]);
            setActiveDialog(null);
            showFeedback(`${newMember.trim()} added to the roster.`);
          }}>
            <span className="eyebrow">ROSTER</span>
            <h2 id="add-member-title">Add team member</h2>
            <p className="modal-description">New members appear at the top of the team board.</p>
            <label className="field-label" htmlFor="new-member-name">Name</label>
            <input id="new-member-name" required value={newMember} onChange={(event) => setNewMember(event.target.value)} />
            <TimezonePicker id="new-member-timezone" value={newMemberTimezone} onChange={setNewMemberTimezone} />
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Cancel</button><button type="submit" className="confirm-button">Add member</button></div>
          </form>
        </div>
      )}

      {activeDialog === "add-customer" && (
        <div className="modal-backdrop">
          <form className="action-modal" role="dialog" aria-modal="true" aria-labelledby="add-customer-title" onSubmit={(event) => {
            event.preventDefault();
            if (!newCustomer.trim()) return;
            setCustomers((all) => [...all, {
              id: `c${Date.now()}`, name: newCustomer.trim(), image: newCustomerImage,
              memberId: members[0]?.id ?? "", temperature: 5, tickets: {}, programs: newCustomerPrograms,
            }]);
            setActiveDialog(null);
            setNewCustomerImage("");
            showFeedback(`${newCustomer.trim()} added to the portfolio.`);
          }}>
            <span className="eyebrow">PORTFOLIO</span>
            <h2 id="add-customer-title">Add customer</h2>
            <label className="field-label" htmlFor="new-customer-name">Customer name</label>
            <input id="new-customer-name" required value={newCustomer} onChange={(event) => setNewCustomer(event.target.value)} />
            <label className="customer-image-upload">
              <span>{newCustomerImage ? "Change customer image" : "Upload customer image"}</span>
              <input type="file" accept="image/*" aria-label="Upload customer image" onChange={(event) => { void uploadCustomerImage(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
            </label>
            <div className="customer-image-preview">
              {newCustomerImage
                ? <img src={newCustomerImage} alt="Customer preview" />
                : <span>{initials(newCustomer.trim() || "Customer")}</span>}
            </div>
            <fieldset className="program-options"><legend>Customer programs <span>Check all that apply</span></legend>
              {supportPrograms.map((program) => <label key={program}><input type="checkbox" checked={newCustomerPrograms.includes(program)} onChange={(event) => setNewCustomerPrograms((selected) => event.target.checked ? [...selected, program] : selected.filter((item) => item !== program))} />{program}</label>)}
            </fieldset>
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Cancel</button><button type="submit" className="confirm-button">Add customer</button></div>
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
                  <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => openIndividualEmailDraft(report)}>Open draft</button><button type="button" className="confirm-button" onClick={() => downloadIndividualReport(report)}>Download {report.name}</button></div>
                </section>
              ))}</div>
            ) : (
              <iframe className="email-rich-preview" title="Formatted email report preview" srcDoc={reportScope === "single" ? emailReport.individualReports[0]?.emailHtml ?? emailReport.emailHtml : emailReport.emailHtml} sandbox="" />
            )}
            {emailReport.teamImage && <img className="report-team-image" src={emailReport.teamImage} alt="Consolidated team capacity dashboard" />}
            {reportScope !== "several" && <div className="report-member-previews">{emailReport.memberImages.map((item) => <figure key={item.name}><img src={item.image} alt={`${item.name} dashboard tile`} /><figcaption>{item.name}</figcaption></figure>)}</div>}
            <div className="modal-actions"><button type="button" className="cancel-button" onClick={() => setActiveDialog(null)}>Close</button><button type="button" className="cancel-button" onClick={openEmailDraft}>Open email draft</button><button type="button" className="confirm-button" onClick={downloadEmailReport}>Download report</button></div>
          </section>
        </div>
      )}

      {listDialog && (
        <div className="modal-backdrop">
          <section className="action-modal list-modal" role="dialog" aria-modal="true" aria-labelledby="list-title">
            <span className="eyebrow">DASHBOARD DIRECTORY</span>
            <h2 id="list-title">{listDialog === "members" ? "Team members" : "Customers"} <small>({listDialog === "members" ? members.length : customers.length})</small></h2>
            <ul>{listDialog === "members"
              ? members.map((member) => <li key={member.id}><span><b>{member.name}</b><small>{member.role} · {member.timezone ?? "UTC"}</small></span><button type="button" className="icon-button" aria-label={`Delete ${member.name}`} onClick={() => { setListDialog(null); setDeleteConfirmation(""); setDeleteRequest({ type: "member", id: member.id }); }}><img src="/trash.svg" alt="" /></button></li>)
              : customers.map((customer) => <li key={customer.id}><span><b>{customer.name}</b><small>{members.find((member) => member.id === customer.memberId)?.name ?? "Unassigned"}{customer.flagged ? " · Flagged red" : ""}</small></span><button type="button" className="icon-button" aria-label={`Delete ${customer.name}`} onClick={() => { setListDialog(null); setDeleteConfirmation(""); setDeleteRequest({ type: "customer", id: customer.id }); }}><img src="/trash.svg" alt="" /></button></li>)
            }</ul>
            <div className="modal-actions"><button type="button" className="confirm-button" onClick={() => setListDialog(null)}>Close</button></div>
          </section>
        </div>
      )}

      {mapOpen && (
        <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setMapOpen(false); }}>
          <section className="action-modal map-modal" role="dialog" aria-modal="true" aria-labelledby="map-title" onClick={(event) => event.stopPropagation()}>
            <span className="eyebrow">GLOBAL COVERAGE</span>
            <h2 id="map-title">Team and customer locations</h2>
            <div className="map-legend"><span><i className="map-legend-dot team" /> Team members</span><span><i className="map-legend-dot customer" /> Customers</span></div>
            <div ref={mapContainerRef} className="team-map-canvas" aria-label="World map showing team and customer locations" />
            <div className="timezone-capacity-list" aria-label="Available capacity by timezone">
              {timezoneCapacitySummary(members, customers, quarter).map((item) => <div key={item.timezone}><b>{item.timezone}</b><span>{item.availablePoints.toFixed(1)} pts · {item.percentage}% available</span></div>)}
            </div>
            <p className="field-hint">Customer pins use the assigned team member's timezone, or backup coverage timezone when set.</p>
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
            <fieldset className="program-options alignment-program-options">
              <legend>Support designations <span>Check all that apply</span></legend>
              {alignmentPrograms.map((program) => (
                <label key={program}>
                  <input
                    type="checkbox"
                    checked={selectedAlignmentPrograms.includes(program)}
                    onChange={(event) => setSelectedAlignmentPrograms((selected) => event.target.checked
                      ? [...selected, program]
                      : selected.filter((item) => item !== program))}
                  />
                  {program}
                </label>
              ))}
            </fieldset>
            {selectedAlignmentPrograms.includes("Backup Coverage") && (
              <div className="coverage-field">
                <TimezonePicker id="backup-coverage-timezone" value={backupCoverageTimezone} onChange={setBackupCoverageTimezone} />
              </div>
            )}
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
                disabled={(alignmentType === "temporary" && !coverageForMemberId) || (selectedAlignmentPrograms.includes("Backup Coverage") && !timeZones.includes(backupCoverageTimezone))}
                onClick={confirmAlignment}
              >Confirm alignment</button>
            </div>
          </section>
        </div>
      )}
      {actionFeedback && <div className="action-feedback" role="status" aria-live="polite"><img src="/green-check.svg" alt="" />{actionFeedback}</div>}
      <footer className="app-footer"><span>TEAM CAPACITY PLANNER</span><span>Changes are saved in this browser.</span></footer>
    </main>
  );
}