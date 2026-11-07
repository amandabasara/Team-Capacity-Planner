
type Person = {
  name: string;
  role: string;
  capacity: number;
  allocated: number;
};

const people: Person[] = [
  { name: "Alex Morgan", role: "Designer", capacity: 40, allocated: 32 },
  { name: "Jamie Lee", role: "Engineer", capacity: 40, allocated: 44 },
  { name: "Sam Rivera", role: "Project Manager", capacity: 32, allocated: 20 },
];

export default function App() {
  const totalCapacity = people.reduce((sum, person) => sum + person.capacity, 0);
  const totalAllocated = people.reduce((sum, person) => sum + person.allocated, 0);

  return (
    <main style={{ maxWidth: 900, margin: "40px auto", padding: 24, fontFamily: "sans-serif" }}>
      <h1>Team capacity</h1>
      <p>Weekly planning overview</p>

      <section style={{ display: "flex", gap: 32, margin: "28px 0" }}>
        <div><strong>{totalCapacity}h</strong><br />Team capacity</div>
        <div><strong>{totalAllocated}h</strong><br />Planned work</div>
        <div><strong>{Math.round((totalAllocated / totalCapacity) * 100)}%</strong><br />Allocated</div>
      </section>

      <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
        <thead>
          <tr>
            {["Team member", "Role", "Capacity", "Planned", "Status"].map((heading) => (
              <th key={heading} style={{ borderBottom: "1px solid #ccc", padding: 12 }}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((person) => {
            const overCapacity = person.allocated > person.capacity;
            return (
              <tr key={person.name}>
                <td style={{ padding: 12 }}>{person.name}</td>
                <td style={{ padding: 12 }}>{person.role}</td>
                <td style={{ padding: 12 }}>{person.capacity}h</td>
                <td style={{ padding: 12 }}>{person.allocated}h</td>
                <td style={{ padding: 12, color: overCapacity ? "#b42318" : "#067647" }}>
                  {overCapacity ? "Over capacity" : "Available"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}


