const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const keys = new Set(["capacity-members", "capacity-customers", "capacity-settings", "capacity-view"]);
const aad = Buffer.from("alignment-hub-vault-v1");
const iterations = 600000;
const maxBytes = 32 * 1024 * 1024;

function validateData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid vault data.");
  for (const [key, value] of Object.entries(data)) {
    if (!keys.has(key) || typeof value !== "string") throw new Error("Invalid vault data.");
  }
}

class Vault {
  constructor(filename) {
    this.filename = filename;
    this.key = null;
    this.salt = null;
    this.data = null;
  }

  exists() {
    try {
      if (!fs.lstatSync(this.filename).isFile()) throw new Error("Vault is not a regular file.");
      return true;
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  }

  lock() {
    if (this.key) this.key.fill(0);
    this.key = null;
    this.salt = null;
    this.data = null;
  }

  initialize(password, data) {
    if (this.exists()) throw new Error("A vault already exists; it cannot be overwritten.");
    if (typeof password !== "string" || password.length < 12 || password.length > 1024) throw new Error("Use a passphrase between 12 and 1024 characters.");
    validateData(data);
    const salt = crypto.randomBytes(16);
    const key = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
    try {
      this.write(data, key, salt);
      this.lock();
      this.key = key;
      this.salt = salt;
      this.data = { ...data };
    } catch (error) {
      key.fill(0);
      throw error;
    }
  }

  unlock(password) {
    this.lock();
    if (typeof password !== "string" || password.length > 1024) throw new Error("Invalid passphrase.");
    const stat = fs.statSync(this.filename);
    if (stat.size > maxBytes) throw new Error("The vault file is too large.");
    const contents = fs.readFileSync(this.filename, "utf8");
    let envelope;
    try {
      envelope = JSON.parse(contents);
      if (envelope.format !== "alignment-hub-vault" || envelope.version !== 1 || envelope.iterations !== iterations) throw new Error();
      const salt = Buffer.from(envelope.salt, "base64");
      const iv = Buffer.from(envelope.iv, "base64");
      const tag = Buffer.from(envelope.tag, "base64");
      const ciphertext = Buffer.from(envelope.ciphertext, "base64");
      if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16) throw new Error();
      const key = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
      try {
        const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
        decipher.setAAD(aad);
        decipher.setAuthTag(tag);
        const data = JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8"));
        validateData(data);
        this.key = key;
        this.salt = salt;
        this.data = data;
      } catch (error) {
        key.fill(0);
        throw error;
      }
    } catch {
      throw new Error("The passphrase is incorrect or the vault is damaged. Your data has not been changed.");
    }
  }

  getItem(key) {
    if (!this.data) throw new Error("The vault is locked.");
    if (!keys.has(key)) throw new Error("Invalid storage key.");
    return this.data[key] ?? null;
  }

  setItems(values) {
    if (!this.data || !this.key || !this.salt) throw new Error("The vault is locked.");
    validateData(values);
    const updated = { ...this.data, ...values };
    this.write(updated, this.key, this.salt);
    this.data = updated;
  }

  write(data, key, salt) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
    const envelope = JSON.stringify({ format: "alignment-hub-vault", version: 1, iterations, salt: salt.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") });
    if (Buffer.byteLength(envelope) > maxBytes) throw new Error("The vault is too large to save.");
    const temporary = path.join(path.dirname(this.filename), `.vault-${crypto.randomBytes(16).toString("hex")}.tmp`);
    let descriptor;
    try {
      descriptor = fs.openSync(temporary, "wx", 0o600);
      fs.writeFileSync(descriptor, envelope);
      fs.fsyncSync(descriptor);
      fs.closeSync(descriptor);
      descriptor = undefined;
      fs.renameSync(temporary, this.filename);
    } catch (error) {
      if (descriptor !== undefined) fs.closeSync(descriptor);
      try { fs.unlinkSync(temporary); } catch (cleanupError) {
        if (cleanupError.code !== "ENOENT") console.error("Could not remove encrypted temporary vault:", cleanupError);
      }
      throw error;
    }
  }
}

module.exports = { Vault };
