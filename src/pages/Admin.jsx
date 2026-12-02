import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Check, ChevronRight, CircleAlert, Plus, Search, Users } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDate, formatDateTime } from "../lib/format";
import { MIN_PASSWORD, MAX_PASSWORD_BYTES } from "../lib/password";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/PageHeader";
import IconTile from "../components/IconTile";
import AccountActions from "../components/AccountActions";
import { EmptyState, LoadError } from "../components/StateMessage";
import { FieldError } from "@/components/ui/field-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/useMediaQuery";

const FILTER_FROM = 6; // search and role filters only appear once the list is long enough to need them
const ALL_ROLES = "all";
const DEACTIVATED = "deactivated"; // a status, offered beside the roles in the same filter
const emptyForm = { account_number: "", password: "", confirm: "", role: "staff" };

export default function Admin() {
  const { user, logout } = useAuth();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false); // the New account popup
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState(""); // a server refusal, shown under the form
  const [fieldErrors, setFieldErrors] = useState({}); // what is wrong with one field, shown beside it
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState(ALL_ROLES);
  const [viewing, setViewing] = useState(null); // account whose details popup is open

  // 401 anywhere means the session is gone: send the user back to login.
  function handleApiError(err, fallback) {
    if (err instanceof ApiError && err.status === 401) {
      logout();
      navigate("/login");
      return null;
    }
    // detail is a readable sentence for our own errors; a 422 detail is a list, so use the fallback.
    if (err instanceof ApiError && typeof err.detail === "string") return err.detail;
    return fallback;
  }

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      setAccounts(await api.listUsers());
    } catch (err) {
      const message = handleApiError(err, "Couldn't load accounts.");
      if (message) setLoadError(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const visibleAccounts = accounts.filter(
    (a) =>
      (roleFilter === ALL_ROLES ||
        (roleFilter === DEACTIVATED ? a.is_active === false : a.role === roleFilter)) &&
      a.account_number.toLowerCase().includes(search.trim().toLowerCase())
  );
  const isYou = (a) => a.id === Number(user?.id);

  // Swap in the account the server sent back, in both the list and the open popup.
  function handleChanged(updated) {
    setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setViewing(updated);
  }
  const showFilters = accounts.length >= FILTER_FROM;
  const lengthOk = form.password.length >= MIN_PASSWORD;
  const matchOk = form.confirm !== "" && form.password === form.confirm;

  function setField(name, value) {
    setFormError("");
    setFieldErrors((e) => ({ ...e, [name]: undefined }));
    setForm((f) => ({ ...f, [name]: value }));
  }

  function closeCreate() {
    setCreating(false);
    setForm(emptyForm);
    setFormError("");
    setFieldErrors({});
  }

  async function handleAdd(e) {
    e.preventDefault();
    const accountNumber = form.account_number.trim();
    const problems = {};
    if (!accountNumber) problems.account_number = "Enter an account number.";
    if (form.password.length < MIN_PASSWORD) problems.password = `Password must be at least ${MIN_PASSWORD} characters.`;
    else if (new TextEncoder().encode(form.password).length > MAX_PASSWORD_BYTES) {
      problems.password = "That password is too long. Use a shorter one.";
    }
    if (form.password !== form.confirm) problems.confirm = "The two passwords don't match.";
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;

    setSubmitting(true);
    try {
      const created = await api.createUser({
        account_number: accountNumber,
        password: form.password,
        role: form.role
      });
      setAccounts((prev) => [...prev, created]);
      closeCreate(); // also clears the form: the password is never kept in the page
      toast(`Created ${created.account_number}`);
    } catch (err) {
      const message = handleApiError(err, "Couldn't create the account. Check the details and try again.");
      if (message) setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Admin"
        description="Manage staff accounts"
        icon={Users}
        tone="indigo"
        actions={
          <Button size="dense" onClick={() => setCreating(true)}>
            <Plus /> New account
          </Button>
        }
      />

      <section>
        {loading && (
          <div className="space-y-2" aria-busy="true" aria-label="Loading accounts">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        )}
        {loadError && <LoadError message={loadError} onRetry={load} />}
        {!loading && !loadError && accounts.length === 0 && (
          <EmptyState icon={Users} tone="indigo" title="No accounts yet.">
            <Button size="dense" onClick={() => setCreating(true)}>
              New account
            </Button>
          </EmptyState>
        )}
        {!loading && !loadError && accounts.length > 0 && (
          <>
            {showFilters && (
              <div className="mb-3 space-y-3">
                <div className="relative">
                  <Search
                    size={16}
                    strokeWidth={1.75}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-label-2"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search accounts"
                    aria-label="Search accounts"
                    className="pl-9"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Tabs value={roleFilter} onValueChange={setRoleFilter} className="overflow-x-auto">
                    <TabsList aria-label="Filter by role">
                      <TabsTrigger value={ALL_ROLES}>All</TabsTrigger>
                      <TabsTrigger value="admin">Admin</TabsTrigger>
                      <TabsTrigger value="staff">Staff</TabsTrigger>
                      <TabsTrigger value={DEACTIVATED}>Deactivated</TabsTrigger>
                    </TabsList>
                  </Tabs>
                  <p className="tabular text-footnote text-label-2">
                    {visibleAccounts.length} of {accounts.length} accounts
                  </p>
                </div>
              </div>
            )}

            {visibleAccounts.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center">
                <IconTile icon={Users} tone="indigo" size="lg" />
                <p className="text-callout text-label-2">No accounts match.</p>
                <Button
                  variant="secondary"
                  size="dense"
                  onClick={() => {
                    setSearch("");
                    setRoleFilter(ALL_ROLES);
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : (
              <ul className="space-y-2">
                {visibleAccounts.map((a) => (
                  <li key={a.id} className="overflow-hidden rounded-lg bg-surface">
                    <button
                      type="button"
                      onClick={() => setViewing(a)}
                      className="flex min-h-14 w-full items-center gap-3 rounded-sm py-2 pl-4 pr-3 text-left"
                      aria-label={`View account ${a.account_number}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2">
                          <span className="truncate text-body text-label">{a.account_number}</span>
                          {isYou(a) && <span className="text-footnote text-label-2">(you)</span>}
                        </p>
                        <p className="text-footnote text-label-2">Created {formatDate(a.created_at)}</p>
                      </div>
                      {a.is_active === false && <span className="text-footnote text-danger-text">Deactivated</span>}
                      {/* Only admins are coloured: they are the accounts worth noticing. */}
                      {a.role === "admin" ? (
                        <Badge variant="accent">Admin</Badge>
                      ) : (
                        <span className="text-footnote text-label-2">Staff</span>
                      )}
                      <ChevronRight size={16} strokeWidth={1.75} className="shrink-0 text-label-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <Dialog open={creating} onOpenChange={(open) => !open && closeCreate()}>
        <DialogContent variant={isDesktop ? "dialog" : "sheet"} aria-describedby={undefined}>
          <form onSubmit={handleAdd} className="space-y-4" noValidate>
            <DialogHeader className="mb-0">
              <DialogTitle>New account</DialogTitle>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label id="acct-role-label">Role</Label>
              <div role="group" aria-labelledby="acct-role-label" className="grid grid-cols-2 gap-2">
                {[
                  ["staff", "Staff", "Sales, inventory, damaged items"],
                  ["admin", "Admin", "Everything, including accounts"]
                ].map(([value, label, note]) => (
                  <Button
                    key={value}
                    type="button"
                    variant={form.role === value ? "primary" : "secondary"}
                    aria-pressed={form.role === value}
                    onClick={() => setField("role", value)}
                    className="h-auto flex-col items-start gap-0.5 whitespace-normal py-2 text-left"
                  >
                    <span>{label}</span>
                    <span className="text-caption font-normal opacity-80">{note}</span>
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acct-number">Account number</Label>
              <Input
                id="acct-number"
                value={form.account_number}
                onChange={(e) => setField("account_number", e.target.value)}
                placeholder="e.g. staff2"
                maxLength={50}
                autoComplete="off"
                aria-invalid={fieldErrors.account_number || formError ? "true" : undefined}
              />
              <FieldError>{fieldErrors.account_number}</FieldError>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acct-password">Password</Label>
              <Input
                id="acct-password"
                type="password"
                value={form.password}
                onChange={(e) => setField("password", e.target.value)}
                maxLength={72}
                autoComplete="new-password"
                aria-invalid={fieldErrors.password ? "true" : undefined}
              />
              <Hint ok={lengthOk}>At least {MIN_PASSWORD} characters</Hint>
              <FieldError>{fieldErrors.password}</FieldError>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acct-confirm">Confirm password</Label>
              <Input
                id="acct-confirm"
                type="password"
                value={form.confirm}
                onChange={(e) => setField("confirm", e.target.value)}
                maxLength={72}
                autoComplete="new-password"
                aria-invalid={fieldErrors.confirm ? "true" : undefined}
              />
              {form.confirm !== "" && (
                <Hint ok={matchOk}>{matchOk ? "Passwords match" : "Passwords don't match yet"}</Hint>
              )}
              <FieldError>{fieldErrors.confirm}</FieldError>
            </div>
            {formError && (
              <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
                <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
                {formError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={closeCreate}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                Create account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent variant={isDesktop ? "dialog" : "sheet"} aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{viewing?.account_number ?? "Account"}</DialogTitle>
          </DialogHeader>
          {viewing && (
            <>
              <dl className="space-y-1.5">
                <div className="flex justify-between gap-4 text-callout">
                  <dt className="text-label-2">Role</dt>
                  <dd className="text-label">{viewing.role === "admin" ? "Admin" : "Staff"}</dd>
                </div>
                <div className="flex justify-between gap-4 text-callout">
                  <dt className="text-label-2">Status</dt>
                  <dd className="text-label">{viewing.is_active === false ? "Deactivated" : "Active"}</dd>
                </div>
                <div className="flex justify-between gap-4 text-callout">
                  <dt className="text-label-2">Created</dt>
                  <dd className="text-label">{formatDateTime(viewing.created_at)}</dd>
                </div>
              </dl>

              <AccountActions
                key={viewing.id}
                account={viewing}
                isYou={isYou(viewing)}
                onChanged={handleChanged}
                onApiError={handleApiError}
              />
            </>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Close</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// What is wrong with the field above it, in words; renders nothing when the field is fine.
// A live rule under a field: muted until it is met, then green with a tick.
function Hint({ ok, children }) {
  return (
    <p className={`flex items-center gap-1.5 text-footnote ${ok ? "text-success-text" : "text-label-2"}`}>
      <Check size={14} strokeWidth={2} className={ok ? "" : "opacity-30"} aria-hidden="true" />
      {children}
    </p>
  );
}
