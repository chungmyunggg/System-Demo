import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

// Calm warning-tone banner under the nav (design.md §7). Not alarming red.
export default function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      className="flex animate-fade-in items-center gap-2 bg-warning/12 px-4 py-2 text-footnote text-warning-text md:px-8 print:hidden"
    >
      <WifiOff size={16} strokeWidth={1.75} aria-hidden="true" />
      You're offline. Changes can't be saved until you reconnect.
    </div>
  );
}
