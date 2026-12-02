import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../lib/api";
import Settings from "./Settings";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const listSuppliers = vi.fn();
const updateSupplier = vi.fn();
const setSupplierActive = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: {
      listSuppliers: (...a) => listSuppliers(...a),
      updateSupplier: (...a) => updateSupplier(...a),
      setSupplierActive: (...a) => setSupplierActive(...a)
    }
  };
});

let isAdmin = true;
vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { account_number: "admin", role: isAdmin ? "admin" : "staff" }, isAdmin, logout: vi.fn() })
}));

const holcim = {
  id: 1,
  name: "Holcim Trading",
  contact_person: "Ana Reyes",
  phone: "09171234567",
  address: "Davao City",
  created_at: "2026-10-01T08:00:00",
  is_active: true
};
const zenith = { ...holcim, id: 2, name: "Zenith Steel", contact_person: null, phone: null, address: null };

beforeEach(() => {
  isAdmin = true;
  listSuppliers.mockResolvedValue([holcim, zenith]);
});

async function mount() {
  render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>
  );
  await screen.findByText("Holcim Trading");
}

const row = (name) => screen.getByText(name).closest("li");

describe("the Suppliers tab for an admin", () => {
  it("offers Edit and a switch on every supplier", async () => {
    await mount();
    for (const name of ["Holcim Trading", "Zenith Steel"]) {
      expect(within(row(name)).getByRole("button", { name: /edit/i })).toBeTruthy();
      expect(within(row(name)).getByRole("button", { name: /switch off/i })).toBeTruthy();
    }
  });

  it("marks a switched-off supplier, so switching one off does not look like nothing happened", async () => {
    listSuppliers.mockResolvedValue([holcim, { ...zenith, is_active: false }]);
    await mount();
    expect(within(row("Zenith Steel")).getByText("Switched off")).toBeTruthy();
    expect(within(row("Zenith Steel")).getByRole("button", { name: /switch on/i })).toBeTruthy();
    expect(within(row("Holcim Trading")).queryByText("Switched off")).toBeNull();
  });
});

describe("the Suppliers tab for staff", () => {
  it("lists suppliers without any way to change one", async () => {
    isAdmin = false;
    await mount();
    expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /switch o/i })).toBeNull();
  });

  it("still shows which suppliers are switched off", async () => {
    isAdmin = false;
    listSuppliers.mockResolvedValue([{ ...holcim, is_active: false }]);
    await mount();
    expect(within(row("Holcim Trading")).getByText("Switched off")).toBeTruthy();
  });
});

describe("editing a supplier", () => {
  async function openEditor(name = "Holcim Trading") {
    await mount();
    fireEvent.click(within(row(name)).getByRole("button", { name: /edit/i }));
  }

  it("opens the form with what is already on file", async () => {
    await openEditor();
    expect(screen.getByLabelText("Name").value).toBe("Holcim Trading");
    expect(screen.getByLabelText(/contact person/i).value).toBe("Ana Reyes");
    expect(screen.getByLabelText(/phone/i).value).toBe("09171234567");
    expect(screen.getByLabelText(/address/i).value).toBe("Davao City");
  });

  it("saves a corrected phone number and shows it in the list", async () => {
    updateSupplier.mockResolvedValue({ ...holcim, phone: "09181112222" });
    await openEditor();
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: "09181112222" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(screen.queryByLabelText("Name")).toBeNull());
    expect(updateSupplier).toHaveBeenCalledWith(1, {
      name: "Holcim Trading",
      contact_person: "Ana Reyes",
      phone: "09181112222",
      address: "Davao City"
    });
    expect(within(row("Holcim Trading")).getByText(/09181112222/)).toBeTruthy();
  });

  it("sends null for an optional field the admin emptied, which clears it on the server", async () => {
    updateSupplier.mockResolvedValue({ ...holcim, contact_person: null });
    await openEditor();
    fireEvent.change(screen.getByLabelText(/contact person/i), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(updateSupplier).toHaveBeenCalled());
    expect(updateSupplier.mock.calls[0][1].contact_person).toBeNull();
  });

  it("will not save a blank name", async () => {
    await openEditor();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(await screen.findByText("Enter the supplier's name.")).toBeTruthy();
    expect(updateSupplier).not.toHaveBeenCalled();
  });

  it("shows the server's refusal under Name when the name is another supplier's", async () => {
    updateSupplier.mockRejectedValue(new ApiError(409, "A supplier named Zenith Steel already exists"));
    await openEditor();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "zenith steel" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(await screen.findByText("A supplier named Zenith Steel already exists")).toBeTruthy();
    // Still open, with what was typed: the admin fixes it rather than starting again.
    expect(screen.getByLabelText("Name").value).toBe("zenith steel");
  });

  it("closes without saving on Cancel and leaves the list as it was", async () => {
    await openEditor();
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: "0000" } });
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(updateSupplier).not.toHaveBeenCalled();
    expect(within(row("Holcim Trading")).getByText(/09171234567/)).toBeTruthy();
  });
});

describe("switching a supplier off and on", () => {
  it("asks first, because a switched-off supplier cannot be used for a new purchase", async () => {
    await mount();
    fireEvent.click(within(row("Holcim Trading")).getByRole("button", { name: /switch off/i }));

    expect(await screen.findByText("Switch off Holcim Trading?")).toBeTruthy();
    expect(setSupplierActive).not.toHaveBeenCalled();
  });

  it("switches it off once confirmed, and marks the row", async () => {
    setSupplierActive.mockResolvedValue({ ...holcim, is_active: false });
    await mount();
    fireEvent.click(within(row("Holcim Trading")).getByRole("button", { name: /switch off/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Switch off" }));

    await waitFor(() => expect(setSupplierActive).toHaveBeenCalledWith(1, false));
    expect(await within(row("Holcim Trading")).findByText("Switched off")).toBeTruthy();
  });

  it("does nothing when the confirmation is cancelled", async () => {
    await mount();
    fireEvent.click(within(row("Holcim Trading")).getByRole("button", { name: /switch off/i }));
    await screen.findByText("Switch off Holcim Trading?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(setSupplierActive).not.toHaveBeenCalled();
    expect(within(row("Holcim Trading")).queryByText("Switched off")).toBeNull();
  });

  it("switches it back on without asking, because that blocks nothing", async () => {
    listSuppliers.mockResolvedValue([{ ...holcim, is_active: false }]);
    setSupplierActive.mockResolvedValue({ ...holcim, is_active: true });
    await mount();
    fireEvent.click(within(row("Holcim Trading")).getByRole("button", { name: /switch on/i }));

    await waitFor(() => expect(setSupplierActive).toHaveBeenCalledWith(1, true));
    await waitFor(() => expect(within(row("Holcim Trading")).queryByText("Switched off")).toBeNull());
  });

  it("says so when the server refuses, instead of looking as if it worked", async () => {
    setSupplierActive.mockRejectedValue(new ApiError(404, "Supplier 1 not found"));
    await mount();
    fireEvent.click(within(row("Holcim Trading")).getByRole("button", { name: /switch off/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Switch off" }));

    expect(await screen.findByText("Supplier 1 not found")).toBeTruthy();
    expect(within(row("Holcim Trading")).queryByText("Switched off")).toBeNull();
  });
});
