import { toast } from "sonner";

// Toast for a finished void. An admin also gets a shortcut to the entry in Settings > Audit Log;
// staff cannot read the audit log (CLAUDE.md §11), so for them it is just the message.
// `group` is the audit tab to open: sales | purchases | damaged_items | returns.
export function voidedToast(message, { isAdmin, navigate, group }) {
  toast(
    message,
    isAdmin
      ? {
          action: {
            label: "View in audit log",
            onClick: () => navigate(`/settings?tab=Audit%20Log&group=${group}`)
          }
        }
      : undefined
  );
}
