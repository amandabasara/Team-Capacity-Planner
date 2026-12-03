import { useState } from "react";
import type { Customer, CustomerNote } from "./snapshot";
import { downloadCustomerNotes, formatCustomerNotes } from "./customerNotes";

export default function CustomerNotesDialog({ customer, onChange, onClose, saving, saveError }: {
  customer: Customer;
  onChange: (notes: CustomerNote[]) => void;
  onClose: () => void;
  saving: boolean;
  saveError: string | null;
}) {
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const notes = customer.notes ?? [];
  const isDirty = editingId ? draft !== (notes.find((note) => note.id === editingId)?.content ?? "") : !!draft.trim();

  function save() {
    setError("");
    const content = draft.trim();
    if (!content) { setError("Enter a note before saving."); return; }
    const now = new Date().toISOString();
    if (editingId) {
      onChange(notes.map((note) => note.id === editingId ? { ...note, content, updatedAt: now } : note));
    } else {
      try {
        onChange([{ id: crypto.randomUUID(), content, createdAt: now }, ...notes]);
      } catch {
        setError("Could not create a note on this device.");
        return;
      }
    }
    setDraft(""); setEditingId(null); setConfirmClose(false);
    setMessage(editingId ? "Note updated." : "Note added.");
  }

  async function copy(text: string) {
    setError(""); setMessage("");
    try {
      if (!navigator.clipboard) throw new Error("Clipboard access is unavailable.");
      await navigator.clipboard.writeText(text);
      setMessage("Copied to the clipboard.");
    } catch {
      setError("Could not copy to the clipboard. Select and copy the note text manually.");
    }
  }

  function exportNotes() {
    setError(""); setMessage("");
    try {
      downloadCustomerNotes([customer]);
      setMessage("Notes download started.");
    } catch {
      setError("Could not export these notes.");
    }
  }

  return <div className="modal-backdrop">
    <section className="action-modal notes-modal" role="dialog" aria-modal="true" aria-labelledby="customer-notes-title">
      <span className="eyebrow">CUSTOMER NOTES</span>
      <h2 id="customer-notes-title">{customer.name}</h2>
      <p className="modal-description">Notes are stored with this customer. Save your draft before copying or exporting. Text exports and copied notes are not encrypted.</p>
      <form onSubmit={(event) => { event.preventDefault(); save(); }}>
        <label className="field-label" htmlFor="customer-note-draft">{editingId ? "Edit note" : "New note"}</label>
        <textarea id="customer-note-draft" rows={4} value={draft} onChange={(event) => { setDraft(event.currentTarget.value); setConfirmClose(false); }} />
        <div className="notes-actions">
          <button type="submit" className="confirm-button">{editingId ? "Save changes" : "Add note"}</button>
          {editingId && <button type="button" className="cancel-button" onClick={() => { setEditingId(null); setDraft(""); setError(""); }}>Cancel edit</button>}
        </div>
      </form>
      <div className="notes-actions">
        <button type="button" className="cancel-button" disabled={!notes.length || isDirty} onClick={() => { void copy(formatCustomerNotes(customer)); }}>Copy all notes</button>
        <button type="button" className="cancel-button" disabled={!notes.length || isDirty} onClick={exportNotes}>Export customer notes (.txt)</button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}
      {saving && <p role="status">Saving encrypted data…</p>}
      {saveError && <p className="settings-error" role="alert">Could not save your changes: {saveError} Keep this window open and export an encrypted snapshot before closing it.</p>}
      {notes.length ? <ol className="customer-notes-list">{notes.map((note, index) => <li key={note.id}>
        <p className="notes-date"><time dateTime={note.createdAt}>{new Date(note.createdAt).toLocaleString()}</time>{note.updatedAt && <> · edited <time dateTime={note.updatedAt}>{new Date(note.updatedAt).toLocaleString()}</time></>}</p>
        <p className="note-content">{note.content}</p>
        <div className="notes-actions">
          <button type="button" className="cancel-button" aria-label={`Copy note ${index + 1}`} disabled={isDirty} onClick={() => { void copy(note.content); }}>Copy</button>
          <button type="button" className="cancel-button" aria-label={`Edit note ${index + 1}`} onClick={() => { if (isDirty) { setError("Save or cancel the current draft before editing another note."); return; } setEditingId(note.id); setDraft(note.content); setDeleteId(null); setError(""); }}>Edit</button>
          {deleteId === note.id ? <>
            <span>Delete this note?</span>
            <button type="button" className="danger-button" onClick={() => { onChange(notes.filter((item) => item.id !== note.id)); if (editingId === note.id) { setEditingId(null); setDraft(""); } setDeleteId(null); setMessage("Note deleted."); }}>Delete permanently</button>
            <button type="button" className="cancel-button" onClick={() => setDeleteId(null)}>Cancel delete</button>
          </> : <button type="button" className="cancel-button" aria-label={`Delete note ${index + 1}`} onClick={() => setDeleteId(note.id)}>Delete</button>}
        </div>
      </li>)}</ol> : <p className="field-hint">No notes yet.</p>}
      {confirmClose && <p className="settings-error" role="alert">Discard the unsaved note?</p>}
      <div className="modal-actions">
        {confirmClose && <button type="button" className="danger-button" onClick={onClose}>Discard note</button>}
        <button type="button" className="confirm-button" onClick={() => { if (isDirty) setConfirmClose(true); else onClose(); }}>Close</button>
      </div>
    </section>
  </div>;
}
