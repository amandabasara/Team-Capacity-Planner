import type { Customer } from "./snapshot";

export function formatCustomerNotes(customer: Customer): string {
  const entries = (customer.notes ?? []).map((note) =>
    `[${note.createdAt}${note.updatedAt ? `; edited ${note.updatedAt}` : ""}]\n${note.content}`
  );
  return `Customer: ${customer.name}\n\n${entries.join("\n\n")}`;
}

export function downloadCustomerNotes(customers: Customer[]): void {
  const withNotes = customers.filter((customer) => customer.notes?.length);
  if (!withNotes.length) throw new Error("There are no notes to export.");
  const contents = withNotes.map(formatCustomerNotes).join("\n\n--------------------\n\n");
  const slug = withNotes.length === 1 ? withNotes[0].name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = slug ? `${slug}-notes.txt` : "alignment-hub-customer-notes.txt";
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}
