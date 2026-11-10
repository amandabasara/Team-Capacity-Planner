import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

type Member = {
  id: string;
  name: string;
  role: string;
  quarterlyHours: Record<string, number>;
};

type Customer = {
  id: string;
  name: string;
  image: string;
  memberId: string;
  temperature: number;
  tickets: Record<string, number>;
};

const now = new Date();
const currentQuarter = `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
const quarters = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]
  .flatMap((year) => [1, 2, 3, 4].map((q) => `${year}-Q${q}`));

const initialMembers: Member[] = [
  { id: "m1", name: "Alex Morgan", role: "Designer", quarterlyHours: { [currentQuarter]: 480 } },
  { id: "m2", name: "Jamie Lee", role: "Engineer", quarterlyHours: { [currentQuarter]: 480 } },
  { id: "m3", name: "Sam Rivera", role: "Project Manager", quarterlyHours: { [currentQuarter]: 384 } },
];

const initialCustomers: Customer[] = [
  { id: "c1", name: "Northstar", image: "", memberId: "m1", temperature: 4, tickets: { [currentQuarter]: 12 } },
  { id: "c2", name: "Acme", image: "", memberId: "m2", temperature: 8, tickets: { [currentQuarter]: 24 } },
  { id: "c3", name: "Brightside", image: "", memberId: "m3", temperature: 3, tickets: { [currentQuarter]: 7 } },
];

function readSaved<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) as T : fallback;
  } catch {
    return fallback;
  }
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

export default function App() {
  const [members, setMembers] = useState<Member[]>(() => readSaved("capacity-members", initialMembers));
  const [customers, setCustomers] = useState<Customer[]>(() => readSaved("capacity-customers", initialCustomers));
  const [quarter, setQuarter] = useState(currentQuarter);
  const [newMember, setNewMember] = useState("");
  const [newCustomer, setNewCustomer] = useState("");

  useEffect(() => localStorage.setItem("capacity-members", JSON.stringify(members)), [members]);
  useEffect(() => localStorage.setItem("capacity-customers", JSON.stringify(customers)), [customers]);

  function updateCustomer(id: string, updates: Partial<Customer>) {
    setCustomers((all) => all.map((customer) =>
      customer.id === id ? { ...customer, ...updates } : customer
    ));
  }

  function updateHours(id: string, hours: number) {
    setMembers((all) => all.map((member) => member.id === id
      ? { ...member, quarterlyHours: { ...member.quarterlyHours, [quarter]: hours } }
      : member
    ));
  }

  async function importCsv(file?: File) {
    if (!file) return;
    const text = await file.text();
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) return;

    const headers = parseCsvLine(lines[0]).map((header) => header.toLowerCase());
    const customerIndex = headers.indexOf("customer");
    const ticketsIndex = headers.indexOf("tickets");
    const quarterIndex = headers.indexOf("quarter");
    const imageIndex = headers.indexOf("image");

    if (customerIndex < 0 || ticketsIndex < 0) {
      alert("CSV needs at least customer and tickets columns.");
      return;
    }

    setCustomers((existing) => {
      const updated = [...existing];
      for (const line of lines.slice(1)) {
        const cells = parseCsvLine(line);
        const name = cells[customerIndex]?.trim();
        const tickets = Number(cells[ticketsIndex]);
        if (!name || !Number.isFinite(tickets)) continue;

        const rowQuarter = cells[quarterIndex]?.trim() || quarter;
        let customer = updated.find((item) => item.name.toLowerCase() === name.toLowerCase());
        if (!customer) {
          customer = {
            id: `c${Date.now()}-${Math.random()}`,
            name,
            image: imageIndex >= 0 ? cells[imageIndex] ?? "" : "",
            memberId: members[0]?.id ?? "",
            temperature: 5,
            tickets: {},
          };
          updated.push(customer);
        }
        customer.tickets = { ...customer.tickets, [rowQuarter]: tickets };
        if (imageIndex >= 0 && cells[imageIndex]) customer.image = cells[imageIndex];
      }
      return updated;
    });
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
    };
  });

  return (
    <main className="app">
      <style>{`
        * { box-sizing: border-box; }
        body { margin: 0; background: #f5f7fb; color: #172033; font-family: system-ui, sans-serif; }
        .app { max-width: 1150px; margin: auto; padding: 32px 22px; }
        header, .toolbar, .member-heading, .customer-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
        h1 { margin: 0 0 6px; font-size: 28px; }
        h2 { font-size: 18px; margin: 0; }
        .muted { color: #667085; font-size: 14px; }
        .toolbar { flex-wrap: wrap; margin: 24px 0; }
        .summary, .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 16px; }
        .summary-card, .card { background: white; border: 1px solid #e4e7ec; border-radius: 14px; padding: 18px; }
        .summary-card strong { display: block; font-size: 24px; margin-top: 5px; }
        .section-title { margin: 30px 0 14px; }
        .member-heading { justify-content: flex-start; }
        .avatar { width: 58px; height: 58px; flex: 0 0 58px; border: 2px solid #d0d5dd; border-radius: 50%; display: grid; place-items: center; font-weight: 700; overflow: hidden; background-color: #eef2ff; background-repeat: no-repeat; background-size: 100% 100%; }
        .customer-avatar { width: 46px; height: 46px; flex-basis: 46px; background: #e8efff; }
        .member-info { flex: 1; }
        label { display: block; font-size: 13px; color: #475467; margin: 12px 0 5px; }
        input, select, button { font: inherit; }
        input[type="text"], input[type="number"], select { border: 1px solid #d0d5dd; border-radius: 8px; padding: 9px 10px; background: white; }
        input[type="number"] { width: 110px; }
        button, .upload { display: inline-block; border: 0; border-radius: 8px; padding: 10px 13px; background: #3448c5; color: white; cursor: pointer; }
        .upload input { display: none; }
        .member-metrics { display: flex; justify-content: space-between; gap: 8px; margin: 14px 0; font-size: 13px; }
        .customer { border-top: 1px solid #eaecf0; padding-top: 12px; margin-top: 12px; }
        .customer-top { justify-content: flex-start; }
        .customer-name { flex: 1; font-weight: 600; }
        .temp-control { display: flex; align-items: center; gap: 7px; color: #667085; font-size: 12px; }
        .temp-slider { width: 100px; accent-color: #dc3545; }
        .customer-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .customer-fields input, .customer-fields select { width: 100%; }
        .add-row { display: flex; gap: 8px; margin-top: 16px; }
        .add-row input { flex: 1; min-width: 0; }
        @media (max-width: 560px) { .app { padding: 22px 14px; } header { align-items: flex-start; flex-direction: column; } }
      `}</style>

      <header>
        <div>
          <h1>Team Capacity Planner</h1>
          <div className="muted">Quarterly team workload and customer overview</div>
        </div>
        <select aria-label="Planning quarter" value={quarter} onChange={(event) => setQuarter(event.target.value)}>
          {quarters.map((item) => <option key={item}>{item}</option>)}
        </select>
      </header>

      <div className="toolbar">
        <span className="muted">Customer workload = ticket points + temperature points. Maximum capacity: 10 points per member.</span>
        <label className="upload">
          Import quarterly tickets CSV
          <input type="file" accept=".csv,text/csv" onChange={(event) => importCsv(event.target.files?.[0])} />
        </label>
      </div>

      <div className="summary">
        <div className="summary-card"><span className="muted">Team members</span><strong>{members.length}</strong></div>
        <div className="summary-card"><span className="muted">Customers</span><strong>{customers.length}</strong></div>
        <div className="summary-card"><span className="muted">Quarter</span><strong>{quarter}</strong></div>
      </div>

      <h2 className="section-title">Team capacity</h2>
      <section className="grid">
        {memberStats.map(({ member, assigned, used, available, fill }) => {
          const avatarStyle: CSSProperties = {
            backgroundImage: `linear-gradient(to top, rgba(52,72,197,.5) ${fill}%, transparent ${fill}%)`,
          };
          return (
            <article className="card" key={member.id}>
              <div className="member-heading">
                <div className="avatar" style={avatarStyle} title={`${Math.round(fill)}% capacity used`}>
                  {initials(member.name)}
                </div>
                <div className="member-info">
                  <h2>{member.name}</h2>
                  <span className="muted">{member.role}</span>
                </div>
              </div>

              <div className="member-metrics">
                <span>Used: <b>{used} / 10 pts</b></span>
                <span>Available: <b>{available}%</b></span>
              </div>

              <label>Quarterly capacity (hours)</label>
              <input
                type="number"
                min="0"
                value={member.quarterlyHours[quarter] ?? 0}
                onChange={(event) => updateHours(member.id, Number(event.target.value))}
              />

              {assigned.map((customer) => {
                const tickets = customer.tickets[quarter] ?? 0;
                return (
                  <div className="customer" key={customer.id}>
                    <div className="customer-top">
                      <div
                        className="avatar customer-avatar"
                        style={customer.image ? { backgroundImage: `url("${customer.image}")` } : undefined}
                        title={customer.name}
                      >
                        {!customer.image && initials(customer.name)}
                      </div>
                      <span className="customer-name">{customer.name}</span>
                      <div className="temp-control">
                        <span>Cool</span>
                        <input
                          className="temp-slider"
                          type="range"
                          min="1"
                          max="10"
                          value={customer.temperature}
                          aria-label={`${customer.name} temperature`}
                          onChange={(event) => updateCustomer(customer.id, { temperature: Number(event.target.value) })}
                        />
                        <span>Hot</span>
                        <b>{customer.temperature}/10</b>
                      </div>
                    </div>
                    <div className="customer-fields">
                      <div>
                        <label>{quarter} tickets: {tickets} · {ticketPoints(tickets)} pts</label>
                        <input
                          type="number"
                          min="0"
                          value={tickets}
                          aria-label={`${customer.name} ticket count`}
                          onChange={(event) => updateCustomer(customer.id, {
                            tickets: { ...customer.tickets, [quarter]: Number(event.target.value) },
                          })}
                        />
                      </div>
                      <div>
                        <label>Customer image URL</label>
                        <input
                          type="text"
                          placeholder="Optional image URL"
                          value={customer.image}
                          onChange={(event) => updateCustomer(customer.id, { image: event.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="add-row">
                <select
                  aria-label={`Assign customer to ${member.name}`}
                  value=""
                  onChange={(event) => {
                    if (event.target.value) updateCustomer(event.target.value, { memberId: member.id });
                  }}
                >
                  <option value="">Assign existing customer…</option>
                  {customers.filter((customer) => customer.memberId !== member.id).map((customer) =>
                    <option key={customer.id} value={customer.id}>{customer.name}</option>
                  )}
                </select>
              </div>
            </article>
          );
        })}
      </section>

      <div className="grid" style={{ marginTop: 16 }}>
        <form className="card" onSubmit={(event) => {
          event.preventDefault();
          if (!newMember.trim()) return;
          setMembers((all) => [...all, {
            id: `m${Date.now()}`, name: newMember.trim(), role: "Team member",
            quarterlyHours: { [quarter]: 0 },
          }]);
          setNewMember("");
        }}>
          <h2>Add team member</h2>
          <div className="add-row">
            <input value={newMember} onChange={(event) => setNewMember(event.target.value)} placeholder="Name" />
            <button type="submit">Add</button>
          </div>
        </form>

        <form className="card" onSubmit={(event) => {
          event.preventDefault();
          if (!newCustomer.trim()) return;
          setCustomers((all) => [...all, {
            id: `c${Date.now()}`, name: newCustomer.trim(), image: "",
            memberId: members[0]?.id ?? "", temperature: 5, tickets: {},
          }]);
          setNewCustomer("");
        }}>
          <h2>Add customer</h2>
          <div className="add-row">
            <input value={newCustomer} onChange={(event) => setNewCustomer(event.target.value)} placeholder="Customer name" />
            <button type="submit">Add</button>
          </div>
        </form>
      </div>
    </main>
  );
}