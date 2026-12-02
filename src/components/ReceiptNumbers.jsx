import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CircleAlert } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { LoadError } from "./StateMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

const MAX_RECEIPT = 99999;

// Admin-only: where automatic receipt numbering continues from (the new paper book's first number).
export default function ReceiptNumbers() {
  const [current, setCurrent] = useState(null);
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // null = every number up to 99999 is used; show an empty box, never the text "null".
  function showNext(next) {
    setCurrent(next);
    setValue(next === null ? "" : String(next));
  }

  function load() {
    setLoading(true);
    setLoadFailed(false);
    api
      .getReceiptNumber()
      .then((r) => showNext(r.next_receipt_no))
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    const next = Number(value);
    if (!/^\d{1,5}$/.test(value) || next < 1 || next > MAX_RECEIPT) {
      setError(`Enter a whole number from 1 to ${MAX_RECEIPT}.`);
      return;
    }
    setSaving(true);
    try {
      const r = await api.setReceiptNumber(next);
      showNext(r.next_receipt_no);
      toast(r.next_receipt_no === null ? "Every receipt number is used" : `Next receipt is ${r.next_receipt_no}`);
    } catch (err) {
      setError(
        err instanceof ApiError && typeof err.detail === "string"
          ? err.detail
          : "Couldn't save the receipt number. Try again."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Skeleton className="h-40 max-w-md rounded-lg" aria-busy="true" aria-label="Loading receipt numbers" />;

  if (loadFailed) return <LoadError message="Couldn't load the receipt number." onRetry={load} />;

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-md space-y-4 rounded-lg bg-surface p-5">
      <h2 className="text-headline text-label">Receipt numbers</h2>
      <p className="text-footnote text-label-2">
        Sales are numbered automatically, one after another. Set the number the next receipt should get, for example when a
        new receipt book starts. A number that is already used is skipped.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="next-receipt">Next receipt number</Label>
        <Input
          id="next-receipt"
          value={value}
          onChange={(e) => {
            setError("");
            setValue(e.target.value.replace(/\D/g, "").slice(0, 5));
          }}
          inputMode="numeric"
          className="tabular font-mono"
          autoComplete="off"
        />
      </div>
      {current === null && (
        <p className="text-footnote text-label-2">
          Every receipt number up to {MAX_RECEIPT} is used. Enter a number to start from again.
        </p>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
          <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" loading={saving} disabled={value === (current === null ? "" : String(current))}>
        Save
      </Button>
    </form>
  );
}
