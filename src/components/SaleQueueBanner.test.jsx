import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SaleQueueBanner from "./SaleQueueBanner";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(cleanup);

const refused = (n, detail) => ({
  key: `/__rejected-sale/${n}`,
  receipt_no: String(90000 + n),
  status: 400,
  detail
});
const first = refused(1, "Not enough stock for Sand Washed: 0 on hand, 1 requested");
const second = refused(2, "Not enough stock for Roofing Nail 2in: 0 on hand, 1 requested");

describe("the queue banner with more than one sale refused", () => {
  it("lists each refusal on its own, with the server's own reason", () => {
    render(<SaleQueueBanner waiting={0} rejected={[first, second]} onDismiss={() => {}} />);

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    expect(alerts[0].textContent).toMatch(/Receipt 90001 could not be sent/);
    expect(alerts[0].textContent).toMatch(/Sand Washed/);
    expect(alerts[1].textContent).toMatch(/Receipt 90002 could not be sent/);
    expect(alerts[1].textContent).toMatch(/Roofing Nail/);
  });

  it("dismisses only the one asked about, by its own key", () => {
    const onDismiss = vi.fn();
    render(<SaleQueueBanner waiting={0} rejected={[first, second]} onDismiss={onDismiss} />);

    fireEvent.click(within(screen.getAllByRole("alert")[1]).getByRole("button", { name: "Dismiss" }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith(second.key);
  });

  it("shows refusals and sales still waiting side by side, worded differently", () => {
    // One is waiting and will send itself; the other needs the cashier.
    render(<SaleQueueBanner waiting={2} rejected={[first]} onDismiss={() => {}} />);

    expect(screen.getByRole("status").textContent).toMatch(/2 sales are saved on this device/);
    expect(screen.getByRole("alert").textContent).toMatch(/Nothing was recorded/);
  });

  it("falls back to the status when the server gave no reason, and names no receipt it was not given", () => {
    render(
      <SaleQueueBanner waiting={0} rejected={[{ key: "k", receipt_no: null, status: 409, detail: "" }]} onDismiss={() => {}} />
    );

    expect(screen.getByRole("alert").textContent).toMatch(/A sale could not be sent/);
    expect(screen.getByRole("alert").textContent).toMatch(/The server refused it \(409\)/);
  });

  it("renders nothing at all when there is nothing to report", () => {
    const { container } = render(<SaleQueueBanner waiting={0} rejected={[]} onDismiss={() => {}} />);
    expect(container.textContent).toBe("");
  });
});
