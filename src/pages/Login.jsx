import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ApiError } from "../lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import OfflineBanner from "@/components/OfflineBanner";

export default function Login() {
  const [accountNumber, setAccountNumber] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(accountNumber, password);
      navigate("/dashboard");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Invalid account number or password.");
      } else if (err instanceof ApiError && err.status === 0) {
        setError(err.detail);
      } else if (err instanceof ApiError && typeof err.detail === "string") {
        setError(err.detail);
      } else {
        setError("The server had a problem. Please try again, or tell an admin if it keeps happening.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh">
      <OfflineBanner />
      <div className="mx-auto flex min-h-dvh w-full max-w-[360px] flex-col justify-center px-4 py-8">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="text-center">
            <img
              src="/logo.svg"
              alt=""
              aria-hidden="true"
              className="mx-auto mb-4 size-14 rounded-[15px] shadow-popover"
            />
            <h1 className="text-title-1 text-label">CapitaLock</h1>
            <p className="mt-1 text-callout text-label-2">Sign in to continue</p>
            <p className="mt-0.5 text-footnote text-label-2">Konztrak Mrchd &amp; Cons. Supplies</p>
          </div>

          <p className="rounded-md bg-warning/12 px-3 py-2 text-footnote text-warning-text">
            Demo with sample data. Sign in as <b>admin</b> or <b>staff</b> with any password. Changes are not saved.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="account-number">Account number</Label>
            <Input
              id="account-number"
              type="text"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              autoComplete="username"
              autoFocus
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
              <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <Button type="submit" loading={loading} className="w-full">
            {loading ? "Signing in" : "Sign in"}
          </Button>
        </form>
      </div>
    </div>
  );
}
