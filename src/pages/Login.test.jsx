import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../lib/api";
import Login from "./Login";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(cleanup);

const login = vi.fn();

vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ login: (...a) => login(...a) }) }));
vi.mock("react-router-dom", () => ({ useNavigate: () => () => {} }));

function signIn() {
  render(<Login />);
  fireEvent.change(screen.getByLabelText(/account number/i), { target: { value: "staff" } });
  fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "wrong" } });
  fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
}

describe("signing in", () => {
  it("shows the server's own words when the account is locked out", async () => {
    // The throttle's whole message is the wait: a generic "invalid account number or
    // password" would have the cashier typing a password that is actually correct.
    login.mockRejectedValueOnce(
      new ApiError(429, "Too many failed sign-in attempts. Try again in 15 minutes.")
    );

    signIn();

    expect(await screen.findByText(/try again in 15 minutes/i)).toBeTruthy();
  });

  it("still says nothing about which half was wrong on an ordinary refusal", async () => {
    login.mockRejectedValueOnce(new ApiError(401, "Invalid account number or password"));

    signIn();

    await waitFor(() => expect(screen.getByText(/invalid account number or password/i)).toBeTruthy());
  });
});
