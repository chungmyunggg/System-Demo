import { expect, test } from "@playwright/test";
import { openAs, sidewaysOverflow } from "./support.js";

// Nothing below 720px had been looked at since 2026-10-25, and jsdom has no layout to check it
// with. 360 is a small Android phone and 390 an iPhone.
const WIDTHS = [360, 390];

// Text anywhere under `selector` that is showing an ellipsis: cut off, whatever element did it.
const cutOff = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(`${sel} *`)]
        .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth)
        .map((el) => el.textContent),
    selector
  );

// Buttons and inputs poking out past the right edge of the window.
const pastTheEdge = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(`${sel} button, ${sel} input`)]
        .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
        .map((el) => el.textContent.trim() || el.id),
    selector
  );

for (const width of WIDTHS) {
  test.describe(`a ${width}px phone`, () => {
    test.beforeEach(async ({ page }) => {
      await openAs(page);
      await page.setViewportSize({ width, height: 800 });
    });

    test("a sale does not scroll sideways, with items in the cart", async ({ page }) => {
      await page.goto("/sales");
      for (const item of ["Portland", "Plywood"]) {
        await page.getByLabel("Add item").click();
        await page.getByLabel("Add item").pressSequentially(item);
        await page.getByRole("option").first().waitFor();
        await page.keyboard.press("Enter");
      }
      await expect(page.getByText("2 items")).toBeVisible();
      expect(await sidewaysOverflow(page)).toBe(0);
    });

    test("a purchase does not scroll sideways, with a supplier and items chosen", async ({ page }) => {
      await page.goto("/purchases");
      await page.getByPlaceholder("Choose a supplier").click();
      await page.getByRole("option").first().click();
      for (const item of ["Portland", "Galvanized"]) {
        await page.locator("#purchase-item-search").click();
        await page.locator("#purchase-item-search").pressSequentially(item);
        await page.getByRole("option").first().waitFor();
        await page.keyboard.press("Enter");
      }
      await expect(page.getByText("2 items")).toBeVisible();
      expect(await sidewaysOverflow(page)).toBe(0);
    });

    // The summary bar at the foot of each form's card ("Current sale", "Current purchase", ...). It was
    // sticky bottom-[4rem+...] to clear the tab bar, but each card is overflow-hidden, which makes the
    // card - not the screen - what a sticky child sticks to, so the bar was only pushed up by 4rem
    // inside its own card, leaving an empty strip under it. All four screens had the same line.
    const FORMS = [
      ["Sales", "/sales", "Complete sale", "current-sale-heading"],
      ["Purchases", "/purchases", "Record purchase", "current-purchase-heading"],
      ["Returns", "/returns", "Record return", "current-return-heading"],
      ["Damaged items", "/damaged-items", "Report damage", "current-report-heading"]
    ];
    const box = (locator) => locator.evaluate((el) => el.getBoundingClientRect().toJSON());

    for (const [name, path, button, heading] of FORMS) {
      test(`${name}: the summary bar sits at the bottom of the card, with no empty strip under it`, async ({ page }) => {
        await page.goto(path);
        // The bar is the button's nearest ancestor with a top border, however deep the button sits in it.
        const bar = page.getByRole("button", { name: button }).locator("xpath=ancestor::div[contains(@class,'border-t')][1]");
        const card = page.locator("section", { has: page.locator(`#${heading}`) });
        await expect(bar).toBeVisible();
        const [b, c] = [await box(bar), await box(card)];
        expect(c.bottom - b.bottom).toBeLessThan(2);
      });
    }

    test("has no bar across the top with the page title in it", async ({ page }) => {
      // A translucent bar that showed "Sales" once the large title scrolled away. The title is
      // already the large heading, and the tab bar says where you are.
      await page.goto("/sales");
      await page.evaluate(() => window.scrollTo(0, 400));
      await expect(page.getByRole("banner")).toHaveCount(0);
    });

    test.describe("the supplier list in Settings", () => {
      const list = "ul";
      const row = (page, name) => page.locator("li", { hasText: name }).first();

      test.beforeEach(async ({ page }) => {
        await page.goto("/settings?tab=Suppliers");
        await page.getByText("Konztrak Building Supplies").waitFor();
      });

      test("does not scroll sideways, and every button is on screen", async ({ page }) => {
        expect(await sidewaysOverflow(page)).toBe(0);
        expect(await pastTheEdge(page, list)).toEqual([]);
      });

      test("shows every supplier's whole name, so the buttons do not squeeze it", async ({ page }) => {
        // They once took their width first: "CDO Builde...", "Konztrak B...", and "S." beside its badge.
        expect(await cutOff(page, list)).toEqual([]);
        await expect(row(page, "Steelworks Trading").getByText("Steelworks Trading", { exact: true })).toBeVisible();
      });

      test("marks the switched-off supplier, and offers to switch it back on", async ({ page }) => {
        const off = row(page, "Steelworks Trading");
        await expect(off.getByText("Switched off")).toBeVisible();
        await expect(off.getByRole("button", { name: "Switch on" })).toBeVisible();
        await expect(row(page, "CDO Builders Co.").getByText("Switched off")).toHaveCount(0);
      });

      test("fits the edit form on screen", async ({ page }) => {
        await row(page, "Konztrak Building Supplies").getByRole("button", { name: "Edit" }).click();
        await expect(page.getByLabel("Name")).toBeVisible();
        expect(await sidewaysOverflow(page)).toBe(0);
        expect(await pastTheEdge(page, list)).toEqual([]);
      });
    });
  });
}
