import { useState } from "react";
import { toast } from "sonner";
import { CircleAlert } from "lucide-react";
import { api } from "../lib/api";
import { MAX_PASSWORD_BYTES, MIN_PASSWORD, passwordProblem } from "../lib/password";
import ConfirmDialog from "./ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Admin actions on one account: reset its password, change its role, deactivate or reactivate it.
// `onChanged` gets the updated account; `onApiError(err, fallback)` returns a message to show,
// or null when it has already dealt with the error (a 401 sends the user to login).
export default function AccountActions({ account, isYou, onChanged, onApiError }) {
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(null); // "role" | "active": awaiting the confirm popup
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isAdmin = account.role === "admin";
  const nextRole = isAdmin ? "staff" : "admin";

  function closeReset() {
    setResetting(false);
    setPassword("");
    setConfirm("");
  }

  // Runs one request; a refusal (e.g. the last active admin) is shown, never assumed to succeed.
  async function run(request, done, fallback) {
    setError("");
    setBusy(true);
    try {
      const updated = await request();
      onChanged(updated);
      toast(done(updated));
      return true;
    } catch (err) {
      const message = onApiError(err, fallback);
      if (message) setError(message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e) {
    e.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    // closeReset also clears the fields: the password is never kept in the page
    if (await run(() => api.resetPassword(account.id, password), (u) => `Password reset for ${u.account_number}`, "Couldn't reset the password. Try again.")) {
      closeReset();
    }
  }

  async function handleConfirm() {
    const kind = pending;
    setPending(null);
    if (kind === "role") {
      await run(() => api.setUserRole(account.id, nextRole), (u) => `${u.account_number} is now ${u.role}`, "Couldn't change the role. Try again.");
    } else {
      await run(
        () => api.setUserActive(account.id, !account.is_active),
        (u) => (u.is_active ? `Reactivated ${u.account_number}` : `Deactivated ${u.account_number}`),
        "Couldn't update the account. Try again."
      );
    }
  }

  return (
    <div className="mt-4 space-y-4 border-t border-separator pt-4">
      <ul className="divide-y divide-separator overflow-hidden rounded-md bg-fill">
        <li className="p-3">
          {resetting ? (
            <form onSubmit={handleReset} noValidate className="space-y-3">
              <p className="text-callout font-semibold text-label">Reset password</p>
              <div className="space-y-1.5">
                <Label htmlFor="reset-password">New password</Label>
                <Input
                  id="reset-password"
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setError("");
                    setPassword(e.target.value);
                  }}
                  maxLength={MAX_PASSWORD_BYTES}
                  autoComplete="new-password"
                  autoFocus
                />
                <p className="text-footnote text-label-2">At least {MIN_PASSWORD} characters</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reset-confirm">Confirm new password</Label>
                <Input
                  id="reset-confirm"
                  type="password"
                  value={confirm}
                  onChange={(e) => {
                    setError("");
                    setConfirm(e.target.value);
                  }}
                  maxLength={MAX_PASSWORD_BYTES}
                  autoComplete="new-password"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="dense"
                  onClick={() => {
                    closeReset();
                    setError("");
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="dense" loading={busy}>
                  Save password
                </Button>
              </div>
            </form>
          ) : (
            <Row title="Password" note="Set a new password for this account.">
              <Button variant="secondary" size="dense" onClick={() => setResetting(true)}>
                Reset
              </Button>
            </Row>
          )}
        </li>
        <li className="p-3">
          <Row
            title="Role"
            note={isYou ? "You can't change your own role." : isAdmin ? "Admin: can manage accounts, suppliers and reports." : "Staff: sales, inventory and damaged items."}
          >
            {!isYou && (
              <Button variant="secondary" size="dense" onClick={() => setPending("role")}>
                Make {nextRole}
              </Button>
            )}
          </Row>
        </li>
      </ul>

      {error && (
        <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
          <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {/* Kept apart from the everyday actions: it is the one that locks someone out. */}
      <div className="rounded-md bg-fill p-3">
        <Row
          title={account.is_active ? "Deactivate account" : "Reactivate account"}
          note={
            isYou
              ? "You can't deactivate your own account."
              : account.is_active
                ? "Blocks login and signs them out. Their records stay."
                : "Lets them log in again."
          }
        >
          {!isYou && (
            <Button variant={account.is_active ? "destructive" : "secondary"} size="dense" onClick={() => setPending("active")}>
              {account.is_active ? "Deactivate" : "Reactivate"}
            </Button>
          )}
        </Row>
      </div>

      <ConfirmDialog
        open={pending === "role"}
        onOpenChange={(open) => !open && setPending(null)}
        title={`Make ${account.account_number} ${nextRole}?`}
        description={
          nextRole === "admin"
            ? "They will be able to manage accounts, suppliers and reports."
            : "They will lose access to accounts, suppliers and reports."
        }
        confirmLabel={`Make ${nextRole}`}
        confirmVariant="primary"
        onConfirm={handleConfirm}
      />
      <ConfirmDialog
        open={pending === "active"}
        onOpenChange={(open) => !open && setPending(null)}
        title={account.is_active ? `Deactivate ${account.account_number}?` : `Reactivate ${account.account_number}?`}
        description={
          account.is_active
            ? "They are signed out and cannot log in again. Their past records stay."
            : "They will be able to log in again."
        }
        confirmLabel={account.is_active ? "Deactivate" : "Reactivate"}
        confirmVariant={account.is_active ? "destructive-solid" : "primary"}
        onConfirm={handleConfirm}
      />
    </div>
  );
}

// One action: what it does on the left, its button on the right.
function Row({ title, note, children }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-callout font-semibold text-label">{title}</p>
        <p className="text-footnote text-label-2">{note}</p>
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}
