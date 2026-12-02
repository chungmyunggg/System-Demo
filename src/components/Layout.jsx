import { useEffect, useState } from "react";
import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  AlertTriangle,
  Undo2,
  BarChart3,
  FileText,
  Users,
  Settings as SettingsIcon,
  LogOut,
  Ellipsis,
  PanelLeftClose,
  PanelLeftOpen
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import OfflineBanner from "./OfflineBanner";
import IconTile from "./IconTile";
import { SaleCartProvider } from "../context/SaleCartContext";
import { PurchaseCartProvider } from "../context/PurchaseCartContext";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", tone: "accent", icon: LayoutDashboard },
  { to: "/inventory", label: "Inventory", tone: "warning", icon: Package },
  { to: "/sales", label: "Sales", tone: "success", icon: ShoppingCart },
  { to: "/purchases", label: "Purchases", tone: "purple", icon: Truck, adminOnly: true },
  { to: "/damaged-items", label: "Damaged Items", tone: "danger", icon: AlertTriangle },
  { to: "/returns", label: "Returns", tone: "indigo", icon: Undo2 },
  { to: "/analytics", label: "Analytics", tone: "frozen", icon: BarChart3 },
  { to: "/reports", label: "Reports", tone: "accent", icon: FileText, adminOnly: true },
  { to: "/admin", label: "Admin", tone: "indigo", icon: Users, adminOnly: true },
  { to: "/settings", label: "Settings", tone: "neutral", icon: SettingsIcon }
];

// Mobile tab bar holds at most five items: four tabs plus "More".
const TAB_PATHS = ["/dashboard", "/inventory", "/sales", "/analytics"];
const TAB_ITEMS = NAV_ITEMS.filter((i) => TAB_PATHS.includes(i.to));
const MORE_ITEMS = NAV_ITEMS.filter((i) => !TAB_PATHS.includes(i.to));

function Sidebar({ collapsed, onToggle, onLogout, role, accountNumber }) {
  const items = NAV_ITEMS.filter((i) => !i.adminOnly || role === "admin");
  const roleLabel = role === "admin" ? "Admin" : "Staff";
  return (
    <aside
      className={cn(
        "material sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-separator transition-[width] duration-sheet ease-ios md:flex print:hidden",
        collapsed ? "w-16" : "w-60"
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2.5",
          collapsed ? "flex-col justify-center gap-2 py-3" : "h-16 pl-5 pr-3"
        )}
      >
        <img src="/logo.svg" alt="" aria-hidden="true" className="size-8 shrink-0" />
        {!collapsed && <span className="text-title-2 text-label">CapitaLock</span>}
        <Button
          variant="tertiary"
          size="icon"
          onClick={onToggle}
          className={cn("size-9", !collapsed && "ml-auto")}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen size={20} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={20} strokeWidth={1.75} aria-hidden="true" />
          )}
        </Button>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 px-2">
        {items.map(({ to, label, tone, icon }) => (
          <NavLink
            key={to}
            to={to}
            title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined}
            className={({ isActive }) =>
              cn(
                "flex h-10 items-center gap-3 rounded-md text-body-dense font-semibold transition-[background-color,transform] duration-press ease-ios active:scale-[0.98]",
                collapsed ? "justify-center" : "px-3",
                isActive ? "bg-accent/12 text-accent-text" : "text-label-2 hover:bg-fill"
              )
            }
          >
            <IconTile icon={icon} tone={tone} size="sm" />
            {!collapsed && label}
          </NavLink>
        ))}
      </nav>

      {/* Hidden when collapsed so a lone log-out icon is not mistaken for the expand control. */}
      {!collapsed && (
        <div className="space-y-2 border-t border-separator p-2">
          <div className="flex items-center gap-2.5 px-3 pb-1 pt-1.5">
            <span
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-fill text-footnote font-semibold text-label-2"
            >
              {role === "admin" ? "A" : "S"}
            </span>
            <div className="min-w-0">
              <p className="truncate text-footnote text-label-2">
                Signed in as <span className="font-semibold text-label">{accountNumber || roleLabel}</span>
              </p>
              {/* Only once the account number is the name above: a session on a token issued
                  before the account_number claim has none, and would read "Admin / Admin". */}
              {accountNumber && <p className="text-caption text-label-2">{roleLabel}</p>}
            </div>
          </div>
          <Button
            variant="tertiary"
            size="dense"
            onClick={onLogout}
            className="w-full justify-start"
            aria-label="Log out"
          >
            <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
            Log out
          </Button>
        </div>
      )}
    </aside>
  );
}

function TabBar({ onLogout, role }) {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreItems = MORE_ITEMS.filter((i) => !i.adminOnly || role === "admin");
  const moreActive = moreItems.some((i) => pathname.startsWith(i.to));

  useEffect(() => setMoreOpen(false), [pathname]);

  const tabClass = (active) =>
    cn(
      "flex min-h-11 flex-1 select-none flex-col items-center justify-center gap-0.5 py-1.5 text-caption transition-[color,transform] duration-press ease-ios active:scale-95",
      active ? "text-accent-text" : "text-label-2"
    );

  return (
    <nav
      aria-label="Main"
      className="material fixed inset-x-0 bottom-0 z-30 flex border-t border-separator pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      {TAB_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} className={({ isActive }) => tabClass(isActive)}>
          {({ isActive }) => (
            <>
              <Icon size={24} strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
              {label}
            </>
          )}
        </NavLink>
      ))}

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogTrigger asChild>
          <button type="button" className={tabClass(moreActive)}>
            <Ellipsis size={24} strokeWidth={1.75} aria-hidden="true" />
            More
          </button>
        </DialogTrigger>
        <DialogContent variant="sheet">
          <DialogHeader>
            <DialogTitle>More</DialogTitle>
          </DialogHeader>
          <ul className="overflow-hidden rounded-md bg-surface">
            {moreItems.map(({ to, label, tone, icon }) => (
              <li key={to} className="border-b border-separator last:border-b-0">
                <NavLink to={to} className="flex h-12 items-center gap-3 px-4 text-body text-label transition-colors duration-press active:bg-fill">
                  <IconTile icon={icon} tone={tone} size="sm" />
                  {label}
                </NavLink>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={onLogout}
                className="flex h-12 w-full items-center gap-3 border-t border-separator px-4 text-body text-danger-text transition-colors duration-press active:bg-fill"
              >
                <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
                Log out
              </button>
            </li>
          </ul>
        </DialogContent>
      </Dialog>
    </nav>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <div className="min-h-dvh md:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-raised focus:px-4 focus:py-2 focus:text-body-dense focus:font-semibold focus:text-label focus:shadow-popover"
      >
        Skip to content
      </a>
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((c) => !c)}
        onLogout={handleLogout}
        role={user?.role}
        accountNumber={user?.accountNumber}
      />

      <div className="min-w-0 flex-1">
        <OfflineBanner />
        <p className="bg-warning/12 px-4 py-1.5 text-center text-footnote text-warning-text">
          Demo with sample data. You can browse everything, but changes are not saved.
        </p>
        <main
          id="main"
          tabIndex={-1}
          key={pathname}
          className="focus:outline-none animate-fade-in px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] pt-4 md:p-8 print:p-0"
        >
          <SaleCartProvider>
            <PurchaseCartProvider>
              <Outlet />
            </PurchaseCartProvider>
          </SaleCartProvider>
        </main>
      </div>

      <TabBar onLogout={handleLogout} role={user?.role} />
    </div>
  );
}
