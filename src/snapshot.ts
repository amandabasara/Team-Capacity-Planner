import { z } from "zod";
import { validSettings } from "./settings";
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
}).passthrough();
const customerSchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string(),
  memberId: z.string(),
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
  sessionPointAfter: z.number(),
  sessionGoal: z.number(),
  renewalDays: z.number(),
  expandPortfolios: z.boolean(),
}).refine(validSettings);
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

export type Member = z.infer<typeof memberSchema>;
export type Customer = z.infer<typeof customerSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;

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

export async function encryptSnapshot(snapshot: Snapshot, password: string): Promise<string> {
  const parsed = snapshotSchema.safeParse(snapshot);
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

export async function decryptSnapshot(contents: string, password: string): Promise<Snapshot> {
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
    return snapshotSchema.parse(JSON.parse(decoder.decode(plaintext)));
  } catch {
    throw new Error("The password is incorrect or the snapshot is damaged or incompatible.");
  }
}

export function saveSnapshot(snapshot: Snapshot, ownerId: string | null): void | Promise<void> {
  const suffix = ownerId ? `:${ownerId}` : "";
  const values: Record<string, string> = {
    [`capacity-members${suffix}`]: JSON.stringify(snapshot.members),
    [`capacity-customers${suffix}`]: JSON.stringify(snapshot.customers),
    [`capacity-settings${suffix}`]: JSON.stringify(snapshot.settings),
    [`capacity-view${suffix}`]: JSON.stringify(snapshot.view),
  };
  return storage.setMany(values);
}
