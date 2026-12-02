import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CircleAlert } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import ConfirmDialog from "./ConfirmDialog";
import { Button } from "@/components/ui/button";

// Admin actions on one supplier row: edit it, or switch it off and back on. A supplier is never
// deleted (purchases and products point at it); switched off, it just cannot be chosen for anything
// new. `onEdit` opens the form; `onChanged` gets the updated supplier.
export default function SupplierActions({ supplier, onEdit, onChanged }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false); // awaiting the confirm popup for switching off
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function setActive(isActive) {
    setAsking(false);
    setError("");
    setBusy(true);
    try {
      const updated = await api.setSupplierActive(supplier.id, isActive);
      onChanged(updated);
      toast(isActive ? `Switched on ${updated.name}` : `Switched off ${updated.name}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        navigate("/login");
      } else {
        // Shown, never assumed to have worked: the row would otherwise look unchanged for no reason.
        setError(err instanceof ApiError && typeof err.detail === "string" ? err.detail : "Couldn't update the supplier. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Button variant="secondary" size="dense" onClick={onEdit}>
          Edit
        </Button>
        {/* Switching on blocks nothing, so it goes straight through; switching off asks first. */}
        <Button
          variant="secondary"
          size="dense"
          loading={busy}
          onClick={() => (supplier.is_active ? setAsking(true) : setActive(true))}
        >
          {supplier.is_active ? "Switch off" : "Switch on"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-footnote text-danger-text">
          <CircleAlert size={14} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Switch off ${supplier.name}?`}
        description="It can't be chosen for a new purchase or given to a product. Past purchases keep its name, and you can switch it back on."
        confirmLabel="Switch off"
        confirmVariant="primary"
        onConfirm={() => setActive(false)}
      />
    </div>
  );
}
