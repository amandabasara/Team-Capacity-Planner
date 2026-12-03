const databaseName = "alignment-hub-vault";
const recordKey = "vault";
const iterations = 600000;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const additionalData = encoder.encode("alignment-hub-browser-vault-v1");
const validKey = /^capacity-(members|customers|settings|view)(:.+)?$|^capacity-data-owner$/;
const maximumBytes = 32 * 1024 * 1024;

type VaultData = Record<string, string>;
type Envelope = { format: "alignment-hub-browser-vault"; version: 1; iterations: number; salt: string; iv: string; ciphertext: string };

function encode(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function validateData(value: unknown): VaultData {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid vault data.");
  for (const [key, item] of Object.entries(value)) {
    if (!validKey.test(key) || typeof item !== "string") throw new Error("Invalid vault data.");
  }
  return value as VaultData;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("data");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open browser storage."));
    request.onblocked = () => reject(new Error("Browser storage is blocked by another window."));
  });
}

async function readEnvelope(): Promise<string | null> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("data", "readonly").objectStore("data").get(recordKey);
      request.onsuccess = () => {
        if (request.result === undefined) resolve(null);
        else if (typeof request.result === "string") resolve(request.result);
        else reject(new Error("The browser vault is damaged."));
      };
      request.onerror = () => reject(request.error ?? new Error("Could not read the browser vault."));
    });
  } finally { db.close(); }
}

async function writeEnvelope(envelope: string): Promise<void> {
  if (encoder.encode(envelope).byteLength > maximumBytes) throw new Error("The browser vault is too large to save.");
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("data", "readwrite");
      transaction.objectStore("data").put(envelope, recordKey);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Could not save the browser vault."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the browser vault."));
    });
  } finally { db.close(); }
}

function legacyData(): VaultData {
  const data: VaultData = {};
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key && validKey.test(key)) {
      const value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    }
  }
  return data;
}

export class BrowserVault {
  private key: CryptoKey | null = null;
  private salt: Uint8Array<ArrayBuffer> | null = null;
  private data: VaultData | null = null;
  private releaseLock: (() => void) | null = null;
  private queue: Promise<void> = Promise.resolve();
  private failed: Error | null = null;
  private pending = 0;
  private onStateChange: ((pending: boolean, error: string | null) => void) | null = null;

  setStateListener(listener: ((pending: boolean, error: string | null) => void) | null): void {
    this.onStateChange = listener;
  }

  async status(): Promise<{ exists: boolean; hasLegacy: boolean }> {
    return { exists: (await readEnvelope()) !== null, hasLegacy: Object.keys(legacyData()).length > 0 };
  }

  private async acquireLock(): Promise<void> {
    if (!navigator.locks) throw new Error("This browser does not support secure single-window storage. Use a current browser that supports Web Locks.");
    await new Promise<void>((resolve, reject) => {
      void navigator.locks.request("alignment-hub-browser-vault", { ifAvailable: true }, async (lock) => {
        if (!lock) { reject(new Error("Alignment Hub is already open in another window. Close it and try again.")); return; }
        await new Promise<void>((release) => { this.releaseLock = release; resolve(); });
      }).catch(reject);
    });
  }

  async open(password: string, create: boolean): Promise<void> {
    if (password.length > 1024 || (create && password.length < 12)) throw new Error("Use a passphrase between 12 and 1024 characters.");
    await this.acquireLock();
    try {
      const contents = await readEnvelope();
      if (create) {
        if (contents !== null) throw new Error("A browser vault already exists. Unlock it instead.");
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const key = await deriveKey(password, salt);
        const data = legacyData();
        await this.persist(data, key, salt);
        this.key = key; this.salt = salt; this.data = data;
      } else {
        if (contents === null) throw new Error("The browser vault was not found.");
        if (encoder.encode(contents).byteLength > maximumBytes) throw new Error("The browser vault is too large.");
        try {
          const envelope = JSON.parse(contents) as Envelope;
          if (envelope.format !== "alignment-hub-browser-vault" || envelope.version !== 1 || envelope.iterations !== iterations) throw new Error("Invalid vault format.");
          const salt = decode(envelope.salt);
          const iv = decode(envelope.iv);
          const ciphertext = decode(envelope.ciphertext);
          if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error("Invalid vault format.");
          const key = await deriveKey(password, salt);
          const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData }, key, ciphertext);
          this.data = validateData(JSON.parse(decoder.decode(plaintext)));
          this.key = key; this.salt = salt;
        } catch {
          throw new Error("The passphrase is incorrect or the browser vault is damaged. Your data has not been changed.");
        }
      }
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close(): void {
    const release = this.releaseLock;
    this.releaseLock = null;
    const finish = () => {
      this.key = null; this.salt = null; this.data = null;
      release?.();
    };
    if (this.pending) void this.queue.then(finish);
    else finish();
  }

  hasUnsavedChanges(): boolean {
    return this.pending > 0 || this.failed !== null;
  }

  getItem(key: string): string | null {
    if (!this.data) throw new Error("The browser vault is locked.");
    if (!validKey.test(key)) throw new Error("Invalid storage key.");
    return this.data[key] ?? null;
  }

  keys(): string[] {
    if (!this.data) throw new Error("The browser vault is locked.");
    return Object.keys(this.data);
  }

  setItems(values: VaultData): Promise<void> {
    validateData(values);
    if (!this.data || !this.key || !this.salt) throw new Error("The browser vault is locked.");
    if (this.failed) return Promise.reject(this.failed);
    this.pending++;
    this.onStateChange?.(true, null);
    const operation = this.queue.then(async () => {
      if (this.failed) throw this.failed;
      if (!this.data || !this.key || !this.salt) throw new Error("The browser vault is locked.");
      const updated = { ...this.data, ...values };
      await this.persist(updated, this.key, this.salt);
      this.data = updated;
    });
    this.queue = operation.catch((reason: unknown) => {
      this.failed = reason instanceof Error ? reason : new Error("Could not save the browser vault.");
    });
    return operation.finally(() => {
      this.pending--;
      this.onStateChange?.(this.pending > 0, this.failed?.message ?? null);
    });
  }

  private async persist(data: VaultData, key: CryptoKey, salt: Uint8Array<ArrayBuffer>): Promise<void> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, key, encoder.encode(JSON.stringify(data)));
    await writeEnvelope(JSON.stringify({ format: "alignment-hub-browser-vault", version: 1, iterations, salt: encode(salt), iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) }));
  }
}
