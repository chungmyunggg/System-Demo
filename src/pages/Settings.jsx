import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Palette, Search, Settings as SettingsIcon } from "lucide-react";
import PageHeader from "../components/PageHeader";
import IconTile from "../components/IconTile";
import { LoadError } from "../components/StateMessage";
import { Input } from "@/components/ui/input";
import { api } from "../lib/api";
import { getTheme, setTheme } from "../lib/theme";
import { useAuth } from "../context/AuthContext";
import AuditLog from "../components/AuditLog";
import SystemStatus from "../components/SystemStatus";
import ReceiptNumbers from "../components/ReceiptNumbers";
import SupplierForm from "../components/SupplierForm";
import SupplierActions from "../components/SupplierActions";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const SEARCH_FROM = 6; // the supplier search only appears once the list is long enough to need it
const ALL_TABS = ["Appearance", "System", "Suppliers", "Receipts", "Audit Log"];

export default function Settings() {
  const { isAdmin } = useAuth();
  // The audit log is admin-only (CLAUDE.md §11); the real endpoint must enforce it too.
  const TABS = isAdmin ? ALL_TABS : ALL_TABS.filter((t) => t !== "Audit Log" && t !== "Receipts");
  // ?tab= lets a link (the void toast's "View in audit log") open a tab directly.
  const [params] = useSearchParams();
  const [activeTab, setActiveTab] = useState(TABS.includes(params.get("tab")) ? params.get("tab") : "Suppliers");
  const [theme, setThemeState] = useState(getTheme);

  function changeTheme(value) {
    setThemeState(value);
    setTheme(value);
  }

  // Suppliers — the real list (name, contact_person, phone, address). New ones are added from
  // Purchases, where they are needed; an admin edits or switches one off from here.
  const [suppliers, setSuppliers] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [suppliersError, setSuppliersError] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");

  async function loadSuppliers() {
    setSuppliersError("");
    try {
      setSuppliers(await api.listSuppliers());
    } catch {
      setSuppliersError("Couldn't load suppliers.");
    }
  }

  // Swaps in the server's copy of one supplier, so the row shows what was really saved.
  function supplierChanged(updated) {
    setSuppliers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }

  const supplierNeedle = supplierSearch.trim().toLowerCase();
  const visibleSuppliers = supplierNeedle
    ? suppliers.filter((s) =>
        [s.name, s.contact_person, s.phone, s.address].some((v) => v?.toLowerCase().includes(supplierNeedle))
      )
    : suppliers;

  useEffect(() => {
    if (activeTab === "Suppliers") loadSuppliers();
  }, [activeTab]);

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Manage your account and system settings"
        icon={SettingsIcon}
        tone="neutral"
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-4 overflow-x-auto">
        <TabsList>
          {TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {tab}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {activeTab === "Appearance" && (
        <section className="max-w-md">
          <h2 className="mb-2 px-4 text-footnote font-semibold uppercase tracking-wide text-label">Appearance</h2>
          <div className="flex items-center justify-between gap-3 rounded-lg bg-surface p-4">
            <span className="flex items-center gap-3 text-body text-label">
              <IconTile icon={Palette} tone="indigo" size="sm" />
              Theme
            </span>
            <Tabs value={theme} onValueChange={changeTheme}>
              <TabsList aria-label="Theme">
                <TabsTrigger value="light">Light</TabsTrigger>
                <TabsTrigger value="dark">Dark</TabsTrigger>
                <TabsTrigger value="system">System</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <p className="mt-2 px-4 text-footnote text-label-2">System follows this device's light or dark setting.</p>
        </section>
      )}

      {activeTab === "Suppliers" && (
        <section className="max-w-2xl">
          <h2 className="mb-2 px-4 text-footnote font-semibold uppercase tracking-wide text-label">Suppliers</h2>
          {suppliers.length >= SEARCH_FROM && (
            <div className="relative mb-3">
              <Search
                size={16}
                strokeWidth={1.75}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-label-2"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder="Search suppliers"
                aria-label="Search suppliers"
                className="pl-9"
              />
            </div>
          )}
          {suppliersError ? (
            <LoadError message={suppliersError} onRetry={loadSuppliers} />
          ) : (
            <ul className="space-y-2">
              {visibleSuppliers.map((s) => (
                <li key={s.id} className="min-h-14 rounded-lg bg-surface px-4 py-2">
                  {editingId === s.id ? (
                    <SupplierForm
                      supplier={s}
                      onUpdated={(updated) => {
                        supplierChanged(updated);
                        setEditingId(null);
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      {/* basis-48: the text keeps at least 12rem, so on a phone the buttons wrap underneath
                          rather than squeezing the name down to a couple of letters. */}
                      <div className="min-w-0 flex-1 basis-48">
                        <div className="flex items-center gap-2">
                          <p className={`truncate text-body ${s.is_active === false ? "text-label-2" : "text-label"}`}>{s.name}</p>
                          {s.is_active === false && (
                            <Badge variant="warning" className="shrink-0">
                              Switched off
                            </Badge>
                          )}
                        </div>
                        <p className="tabular truncate text-footnote text-label-2">
                          {[s.contact_person, s.phone].filter(Boolean).join(" · ")}
                        </p>
                        {s.address && <p className="truncate text-footnote text-label-2">{s.address}</p>}
                      </div>
                      {isAdmin && (
                        <SupplierActions supplier={s} onEdit={() => setEditingId(s.id)} onChanged={supplierChanged} />
                      )}
                    </div>
                  )}
                </li>
              ))}
              {suppliers.length === 0 && <li className="p-6 text-center text-callout text-label-2">No suppliers yet.</li>}
              {suppliers.length > 0 && visibleSuppliers.length === 0 && (
                <li className="p-6 text-center text-callout text-label-2">No suppliers match.</li>
              )}
            </ul>
          )}
          {isAdmin && (
            <p className="mt-2 px-4 text-footnote text-label-2">Add a new supplier from the Purchases screen.</p>
          )}
        </section>
      )}

      {activeTab === "Receipts" && isAdmin && <ReceiptNumbers />}

      {activeTab === "Audit Log" && isAdmin && <AuditLog />}

      {activeTab === "System" && <SystemStatus />}
    </div>
  );
}
