import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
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
  try {
    return [...new Set(["UTC", ...Intl.supportedValuesOf("timeZone")])].sort();
  } catch {
    return ["UTC", "America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York", "Europe/London", "Europe/Paris", "Africa/Johannesburg", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland"];
  }
}

const timeZones = getTimeZones();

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

function defaultCustomerImage(name: string) {
  return initialCustomers.find((customer) => customer.name.toLowerCase() === name.toLowerCase())?.image ?? "";
}

function ticketPoints(tickets: number) {
  if (tickets < 10) return 1;
  if (tickets < 20) return 2;
  if (tickets <= 30) return 3;
  return 4;
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
}

function parseCsvLine(line: string) {
  return (line.match(/(".*?"|[^,]+)(?=\s*,|\s*$)/g) ?? [])
    .map((cell) => cell.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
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
  const [importNotice, setImportNotice] = useState("");
  const [pendingAlignment, setPendingAlignment] = useState<{ customerId: string; memberId: string } | null>(null);
  const [alignmentType, setAlignmentType] = useState<AlignmentType>("permanent");
  const [coverageForMemberId, setCoverageForMemberId] = useState("");
  const [selectedAlignmentPrograms, setSelectedAlignmentPrograms] = useState<string[]>([]);
  const [backupCoverageTimezone, setBackupCoverageTimezone] = useState("");

  useEffect(() => localStorage.setItem("capacity-members", JSON.stringify(members)), [members]);
  useEffect(() => localStorage.setItem("capacity-customers", JSON.stringify(customers)), [customers]);

  function updateCustomer(id: string, updates: Partial<Customer>) {
    setCustomers((all) => all.map((customer) =>
      customer.id === id ? { ...customer, ...updates } : customer
    ));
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
    });
    setPendingAlignment(null);
  }

  const memberStats = members.map((member) => {
    const assigned = customers.filter((customer) => customer.memberId === member.id);
    const used = assigned.reduce(
      (sum, customer) => sum + ticketPoints(customer.tickets[quarter] ?? 0) + customer.temperature,
      0,
    );
    return {
      member,
      assigned,
      used,
      available: Math.max(0, Math.round((1 - used / 10) * 100)),
      fill: Math.min(100, (used / 10) * 100),
      sessionHours: clampScaleValue(member.quarterlyHours[quarter] ?? 0, 100),
    };
  });

  return (
    <main className="app">
      <header className="app-header">
        <div className="brand-mark"><img src="/capacity-scale.svg" alt="" /></div>
        <div className="header-copy">
          <span className="eyebrow">OPERATIONS / CAPACITY</span>
          <h1>Team capacity</h1>
          <p>Quarterly workload, ownership, and customer temperature.</p>
        </div>
        <div className="quarter-control">
          <label htmlFor="planning-quarter">Planning quarter</label>
          <p>Choose the period shown across the planner.</p>
          <div className="select-shell">
            <select id="planning-quarter" value={quarter} onChange={(event) => setQuarter(event.target.value)}>
              {quarters.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
        </div>
      </header>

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
        </div>
      </section>
      {importNotice && <p className="import-notice" role="status">{importNotice}</p>}

      <section className="management-grid" aria-label="Manage roster and customers">
        <form className="management-panel" onSubmit={(event) => {
          event.preventDefault();
          if (!newMember.trim() || !timeZones.includes(newMemberTimezone)) return;
          setMembers((all) => [...all, {
            id: `m${Date.now()}`, name: newMember.trim(), role: "Designated Support Engineer", timezone: newMemberTimezone,
            quarterlyHours: { [quarter]: 0 },
          }]);
          setNewMember("");
          setNewMemberTimezone("");
        }}>
          <span className="eyebrow">ROSTER</span>
          <h2>Add team member</h2>
          <p>Add a designated support engineer and their timezone.</p>
          <div className="add-row">
            <input aria-label="New team member name" value={newMember} onChange={(event) => setNewMember(event.target.value)} placeholder="Name" />
          </div>
          <TimezonePicker id="new-member-timezone" value={newMemberTimezone} onChange={setNewMemberTimezone} />
          <button type="submit">Add member</button>
        </form>

        <form className="management-panel" onSubmit={(event) => {
          event.preventDefault();
          if (!newCustomer.trim()) return;
          setCustomers((all) => [...all, {
            id: `c${Date.now()}`, name: newCustomer.trim(), image: defaultCustomerImage(newCustomer.trim()),
            memberId: members[0]?.id ?? "", temperature: 5, tickets: {}, programs: newCustomerPrograms,
          }]);
          setNewCustomer("");
          setNewCustomerPrograms([]);
        }}>
          <span className="eyebrow">PORTFOLIO</span>
          <h2>Add customer</h2>
          <p>New accounts start with a neutral temperature score.</p>
          <div className="add-row">
            <input aria-label="New customer name" value={newCustomer} onChange={(event) => setNewCustomer(event.target.value)} placeholder="Customer name" />
            <button type="submit">Add customer</button>
          </div>
          <fieldset className="program-options">
            <legend>Customer programs <span>Check all that apply</span></legend>
            {supportPrograms.map((program) => (
              <label key={program}>
                <input
                  type="checkbox"
                  checked={newCustomerPrograms.includes(program)}
                  onChange={(event) => setNewCustomerPrograms((selected) => event.target.checked
                    ? [...selected, program]
                    : selected.filter((item) => item !== program))}
                />
                {program}
              </label>
            ))}
          </fieldset>
        </form>
      </section>

      <section className="summary" aria-label="Quarter summary">
        <div className="summary-item"><span className="eyebrow">TEAM MEMBERS</span><strong>{members.length}</strong></div>
        <div className="summary-item"><span className="eyebrow">CUSTOMERS</span><strong>{customers.length}</strong></div>
        <div className="summary-item"><span className="eyebrow">ACTIVE QUARTER</span><strong>{quarter}</strong></div>
      </section>

      <div className="section-heading">
        <div>
          <span className="eyebrow">PEOPLE & OWNERSHIP</span>
          <h2>Team capacity</h2>
        </div>
        <span className="section-note">{customers.length} customer relationships</span>
      </div>
      <section className="member-grid" aria-label="Team capacity by member">
        {memberStats.map(({ member, assigned, used, available, fill, sessionHours }) => (
          <article className="member-card" key={member.id}>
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
              <div className="range-control hours-range">
                <input
                  id={`hours-${member.id}`}
                  className="measurement-slider"
                  type="range"
                  min="0"
                  max="100"
                  value={sessionHours}
                  style={{ "--range-progress": `${sessionHours}%` } as CSSProperties}
                  aria-label={`${member.name} session hours this quarter`}
                  aria-valuetext={`${sessionHours} hours; 80-hour goal`}
                  disabled
                  title="Session hours are set by the quarterly CSV import."
                />
                <span className="goal-marker" aria-hidden="true" />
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
                    <div className="customer-avatar" title={customer.name}>
                      {customer.image && <img src={customer.image} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
                      <span>{initials(customer.name)}</span>
                    </div>
                    <div className="customer-identity">
                      <span className="customer-name">{customer.name}</span>
                      <span className="customer-subtitle">
                        {customer.alignmentType === "temporary" && customer.coverageForMemberId
                          ? `Temporary coverage for ${members.find((item) => item.id === customer.coverageForMemberId)?.name ?? "team member"}`
                          : "Customer account"}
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
      <footer className="app-footer"><span>TEAM CAPACITY PLANNER</span><span>Changes are saved in this browser.</span></footer>
    </main>
  );
}