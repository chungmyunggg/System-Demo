import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CircleAlert, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { cn } from "@/lib/utils";
import ConfirmDialog from "./ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const EMPTY = { name: "", contact_person: "", phone: "", address: "" };
const FIELDS = [
  ["name", "Name", 100],
  ["contact_person", "Contact person (optional)", 100],
  ["phone", "Phone (optional)", 20],
  ["address", "Address (optional)", undefined]
];

// The one supplier form. Adding: used by Purchases (inline, so a purchase can carry on) and by
// Settings; `onCreated` gets the saved supplier. Editing: pass `supplier` and `onUpdated`, and the
// form starts from what is on file. Admin-only on the server either way; `onCancel` adds a close button.
export default function SupplierForm({ supplier, onCreated, onUpdated, onCancel, className }) {
  const editing = Boolean(supplier);
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(() =>
    editing
      ? {
          name: supplier.name,
          contact_person: supplier.contact_person ?? "",
          phone: supplier.phone ?? "",
          address: supplier.address ?? ""
        }
      : EMPTY
  );
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState(""); // empty or already used: shown under Name
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false); // name checked, awaiting the confirm popup
  // Per supplier when editing, so the labels stay unique if two forms are ever open together.
  const idPrefix = editing ? `edit-supplier-${supplier.id}` : "new-supplier";

  function review() {
    if (!form.name.trim()) {
      setNameError("Enter the supplier's name.");
      return;
    }
    // Fixing a typo needs no "are you sure"; adding a supplier to the list does.
    if (editing) save();
    else setConfirming(true);
  }

  async function save() {
    setConfirming(false);
    const name = form.name.trim();
    setSaving(true);
    try {
      const payload = {
        name,
        contact_person: form.contact_person.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null
      };
      if (editing) {
        // Every field is sent, so one the admin emptied goes as null and is cleared on the server.
        const updated = await api.updateSupplier(supplier.id, payload);
        toast(`Saved ${updated.name}`);
        onUpdated(updated);
      } else {
        const created = await api.createSupplier(payload);
        toast(`Added ${created.name}`);
        setForm(EMPTY);
        onCreated(created);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        navigate("/login");
      } else if (!editing && err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        // The server has no way to add suppliers yet.
        setError("Adding suppliers isn't available on the server yet.");
      } else if (err instanceof ApiError && err.status === 409 && typeof err.detail === "string") {
        // "A supplier named Holcim Trading already exists" — names the row already on file.
        setNameError(err.detail);
      } else if (err instanceof ApiError && typeof err.detail === "string") {
        setError(err.detail);
      } else {
        setError(editing ? "Couldn't save the supplier. Try again." : "Couldn't add the supplier. Try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {/* Not a <form>: it sits inside the purchase form, and Enter here must add the supplier
          instead of submitting the purchase. */}
      <div
        className={cn("space-y-3 rounded-md bg-fill p-4", className)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            review();
          }
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-callout font-semibold text-label">{editing ? "Edit supplier" : "New supplier"}</h3>
          {onCancel && (
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              onClick={onCancel}
              aria-label={editing ? "Cancel editing supplier" : "Cancel new supplier"}
            >
              <X size={20} strokeWidth={1.75} />
            </Button>
          )}
        </div>
        {FIELDS.map(([field, label, max]) => (
          <div key={field} className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-${field}`}>{label}</Label>
            <Input
              id={`${idPrefix}-${field}`}
              value={form[field]}
              maxLength={max}
                onChange={(e) => {
                setError("");
                if (field === "name") setNameError("");
                setForm((f) => ({ ...f, [field]: e.target.value }));
              }}
              autoComplete="off"
              aria-invalid={field === "name" && nameError ? "true" : undefined}
            />
            {field === "name" && nameError && (
              <p role="alert" className="flex items-start gap-1.5 text-footnote text-danger-text">
                <CircleAlert size={14} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
                {nameError}
              </p>
            )}
          </div>
        ))}
        {error && (
          <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
            <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        <Button type="button" variant="secondary" loading={saving} onClick={review}>
          {editing ? "Save changes" : "Add supplier"}
        </Button>
      </div>

      {/* Outside the div above: a dialog's key events bubble through React to its parent. */}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Add this supplier?"
        description={`"${form.name.trim()}" will be saved to the supplier list.`}
        confirmLabel="Add supplier"
        confirmVariant="primary"
        onConfirm={save}
      />
    </>
  );
}
