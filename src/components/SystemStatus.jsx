import { useEffect, useState } from "react";
import { api, API_BASE_URL } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import pkg from "../../package.json";

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

// Read-only facts about this installation. Everything here is measured or read from the app
// itself; nothing is saved.
export default function SystemStatus() {
  const { user } = useAuth();
  const online = useOnline();
  const [server, setServer] = useState("checking");
  const roleLabel = user?.role === "admin" ? "Admin" : "Staff";

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then(() => !cancelled && setServer("connected"))
      .catch(() => !cancelled && setServer("unreachable"));
    return () => {
      cancelled = true;
    };
  }, [online]);

  const rows = [
    ["Store", "Konztrak Mrchd & Cons. Supplies"],
    ["Application", `CapitaLock ${pkg.version}`],
    ["Server", { checking: "Checking…", connected: "Connected", unreachable: "Can't reach the server" }[server]],
    ["Server address", API_BASE_URL || window.location.origin],
    ["This device", online ? "Online" : "Offline"],
    ["Signed in as", user?.accountNumber ? `${user.accountNumber} (${roleLabel})` : roleLabel]
  ];

  return (
    <section className="max-w-md">
      <h2 className="mb-2 px-4 text-footnote font-semibold uppercase tracking-wide text-label">System</h2>
      <dl className="space-y-3 rounded-lg bg-surface p-4">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 text-callout">
            <dt className="text-label-2">{label}</dt>
            <dd className="text-right text-label">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
