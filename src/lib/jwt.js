// The backend puts { sub, role, account_number, exp } in the JWT payload (see
// backend/app/core/security.py). We only need to read it client-side to
// know who's logged in — the backend re-checks the role on every request,
// so this is UX only, never a security boundary.
export function decodeJwtPayload(token) {
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
}

export function isExpired(payload) {
  if (!payload?.exp) return true;
  return Date.now() >= payload.exp * 1000;
}
