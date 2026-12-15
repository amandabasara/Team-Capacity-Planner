import { z } from "zod";
import { normalizeTicketThresholds, validSettings } from "./settings";
import { storage } from "./storage";

const numberMap = z.record(z.string(), z.number().finite());
const memberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  state: z.string().optional(),
  timezone: z.string().optional(),
  quarterlyHours: numberMap,
  responsibilities: z.array(z.enum(["backline", "peer-backup", "team-lead"])).optional(),
  projectQuarters: z.array(z.string().regex(/^\d{4}-Q[1-4]$/)).optional(),
  status: z.enum(["active", "inactive"]).optional().catch(undefined),
}).passthrough();
const customerNoteSchema = z.object({
  id: z.string().min(1),
  content: z.string().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime().optional(),
}).passthrough();
const customerSchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string(),
  memberId: z.string(),
  additionalMemberIds: z.array(z.string()).optional().catch(undefined),
  temperature: z.number().finite(),
  temperatureScale: z.literal(5).optional(),
  tickets: numberMap,
  renewalDate: z.string().optional(),
  ticketMonths: numberMap.optional(),
  alignmentType: z.enum(["permanent", "temporary"]).optional(),
  coverageForMemberId: z.string().optional(),
  programs: z.array(z.string()).optional(),
  supportPrograms: z.array(z.string()).optional(),
  backupCoverageTimezone: z.string().optional(),
  flagged: z.boolean().optional(),
  slackUrl: z.string().optional(),
  salesforceUrl: z.string().optional(),
  notes: z.array(customerNoteSchema).optional(),
}).passthrough().refine((customer) => customer.temperatureScale !== 5
  || (Number.isInteger(customer.temperature) && customer.temperature >= 1 && customer.temperature <= 5));
const settingsSchema = z.object({
  accentColor: z.string(),
  backgroundColor: z.string(),
  capacityPoints: z.number(),
  estimateMinPoints: z.number(),
  estimateMaxPoints: z.number(),
  ticketTwoStarts: z.number(),
  ticketThreeStarts: z.number(),
  ticketFourStarts: z.number(),
  ticketFiveStarts: z.number().optional(),
  sessionPointAfter: z.number(),
  sessionGoal: z.number(),
  renewalDays: z.number(),
  expandPortfolios: z.boolean(),
}).transform(normalizeTicketThresholds).refine(validSettings);
const snapshotSchema = z.object({
  version: z.literal(1),
  members: z.array(memberSchema),
  customers: z.array(customerSchema),
  settings: settingsSchema,
  view: z.object({
    quarter: z.string().regex(/^\d{4}-Q[1-4]$/),
    portfolioOverrides: z.record(z.string(), z.boolean()),
  }),
});

const uniqueIds = (records: { id: string }[]) => new Set(records.map((record) => record.id)).size === records.length;
const partialSnapshotSchema = z.discriminatedUnion("kind", [
  z.object({ version: z.literal(2), kind: z.literal("members"), members: z.array(memberSchema).refine(uniqueIds) }).strict(),
  z.object({ version: z.literal(2), kind: z.literal("customers"), customers: z.array(customerSchema).refine(uniqueIds) }).strict(),
]);
const snapshotFileSchema = z.union([snapshotSchema, partialSnapshotSchema]);

export type Member = z.infer<typeof memberSchema>;
export type Customer = z.infer<typeof customerSchema>;
export type CustomerNote = z.infer<typeof customerNoteSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type SnapshotFile = z.infer<typeof snapshotFileSchema>;
export type PartialImportMode = "replace" | "merge";

const envelopeSchema = z.object({
  format: z.literal("alignment-hub-snapshot"),
  version: z.literal(1),
  iterations: z.literal(600000),
  salt: z.string(),
  iv: z.string(),
  ciphertext: z.string(),
}).strict();
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const additionalData = encoder.encode("alignment-hub-snapshot-v1");
export const maxSnapshotBytes = 32 * 1024 * 1024;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptSnapshot(snapshot: SnapshotFile, password: string): Promise<string> {
  const parsed = snapshotFileSchema.safeParse(snapshot);
  if (!parsed.success) throw new Error("The current dashboard data cannot be exported. Check the data and try again.");
  const data = parsed.data;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, key, encoder.encode(JSON.stringify(data)));
  const envelope = JSON.stringify({ format: "alignment-hub-snapshot", version: 1, iterations: 600000, salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) });
  if (encoder.encode(envelope).byteLength > maxSnapshotBytes) throw new Error("Snapshot is too large to export.");
  return envelope;
}

export async function decryptSnapshot(contents: string, password: string): Promise<SnapshotFile> {
  let envelope: z.infer<typeof envelopeSchema>;
  try {
    envelope = envelopeSchema.parse(JSON.parse(contents));
  } catch {
    throw new Error("This is not a supported snapshot file.");
  }
  try {
    const salt = fromBase64(envelope.salt);
    const iv = fromBase64(envelope.iv);
    const ciphertext = fromBase64(envelope.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error("Invalid encrypted data.");
    const key = await deriveKey(password, salt);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData }, key, ciphertext);
    return snapshotFileSchema.parse(JSON.parse(decoder.decode(plaintext)));
  } catch {
    throw new Error("The password is incorrect or the snapshot is damaged or incompatible.");
  }
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const incomingById = new Map(incoming.map((item) => [item.id, item]));
  const currentIds = new Set(current.map((item) => item.id));
  return [...current.map((item) => incomingById.get(item.id) ?? item), ...incoming.filter((item) => !currentIds.has(item.id))];
}

export function customerMemberIds(customer: Pick<Customer, "memberId" | "additionalMemberIds">): string[] {
  return [...new Set([customer.memberId, ...(customer.additionalMemberIds ?? [])].filter(Boolean))];
}

// Adapts imported customers to the current model: every aligned member must exist,
// the primary member comes first, and coverage details never point at missing members.
function reconcileCustomers(customers: Customer[], memberIds: Set<string>) {
  let unassigned = 0;
  let clearedCoverage = 0;
  const reconciled = customers.map((customer) => {
    const kept = customerMemberIds(customer).filter((id) => memberIds.has(id));
    const missingMember = Boolean(customer.memberId) && !memberIds.has(customer.memberId);
    const missingCoverage = Boolean(customer.coverageForMemberId && !memberIds.has(customer.coverageForMemberId));
    if (missingMember && !kept.length) unassigned++;
    const clearCoverage = Boolean(customer.coverageForMemberId) && (missingMember || missingCoverage);
    if (clearCoverage) clearedCoverage++;
    const normalized = { ...customer, memberId: kept[0] ?? "", additionalMemberIds: kept.slice(1) };
    if (!clearCoverage && !(missingMember && !kept.length)) return normalized;
    return {
      ...normalized,
      alignmentType: kept.length ? "permanent" as const : undefined,
      coverageForMemberId: undefined,
      backupCoverageTimezone: undefined,
    };
  });
  return { customers: reconciled, unassigned, clearedCoverage };
}

export function prepareSnapshotImport(snapshot: SnapshotFile, current: Snapshot, mode: PartialImportMode) {
  if (snapshot.version === 1) {
    const { customers } = reconcileCustomers(snapshot.customers, new Set(snapshot.members.map((member) => member.id)));
    return { data: { ...snapshot, customers }, unassigned: 0, clearedCoverage: 0 };
  }
  const members = snapshot.kind === "members"
    ? mode === "merge" ? mergeById(current.members, snapshot.members) : snapshot.members
    : current.members;
  const customers = snapshot.kind === "customers"
    ? mode === "merge" ? mergeById(current.customers, snapshot.customers) : snapshot.customers
    : current.customers;
  const reconciled = reconcileCustomers(customers, new Set(members.map((member) => member.id)));
  return {
    data: { members, customers: reconciled.customers },
    unassigned: reconciled.unassigned,
    clearedCoverage: reconciled.clearedCoverage,
  };
}

export function saveSnapshot(snapshot: SnapshotFile, ownerId: string | null, current: Snapshot, mode: PartialImportMode): void | Promise<void> {
  const suffix = ownerId ? `:${ownerId}` : "";
  const { data, unassigned, clearedCoverage } = prepareSnapshotImport(snapshot, current, mode);
  const values: Record<string, string> = {};
  if (snapshot.version === 1 || snapshot.kind === "members") values[`capacity-members${suffix}`] = JSON.stringify(data.members);
  if (snapshot.version === 1 || snapshot.kind === "customers" || snapshot.kind === "members") values[`capacity-customers${suffix}`] = JSON.stringify(data.customers);
  if (snapshot.version === 1) {
    values[`capacity-settings${suffix}`] = JSON.stringify(snapshot.settings);
    values[`capacity-view${suffix}`] = JSON.stringify(snapshot.view);
  }
  return storage.setMany(values);
}
