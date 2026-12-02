import { createContext, useContext, useEffect, useState } from "react";
import { api, setToken, clearToken } from "../lib/api";
import { decodeJwtPayload, isExpired } from "../lib/jwt";

const AuthContext = createContext(null);

function loadUserFromStorage() {
  const token = localStorage.getItem("capitalock_token");
  if (!token) return null;
  const payload = decodeJwtPayload(token);
  if (!payload || isExpired(payload)) {
    clearToken();
    return null;
  }
  return { id: payload.sub, role: payload.role, accountNumber: payload.account_number };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(loadUserFromStorage);

  // If the token expires while the tab is open, drop the session.
  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem("capitalock_token");
    const payload = decodeJwtPayload(token);
    const msLeft = payload.exp * 1000 - Date.now();
    const timer = setTimeout(() => setUser(null), Math.max(msLeft, 0));
    return () => clearTimeout(timer);
  }, [user]);

  async function login(accountNumber, password) {
    const data = await api.login(accountNumber, password); // throws ApiError on 401
    setToken(data.access_token);
    const payload = decodeJwtPayload(data.access_token);
    setUser({ id: payload.sub, role: payload.role, accountNumber: payload.account_number });
  }

  function logout() {
    clearToken();
    setUser(null);
  }

  const value = {
    user,
    isAdmin: user?.role === "admin",
    isAuthenticated: !!user,
    login,
    logout
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
