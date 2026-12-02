import { expect, test } from "@playwright/test";
import { openAs, products } from "./support.js";

// Where the open list sits against the box it belongs to. Needs a real layout engine.
const geometry = (page) =>
  page.evaluate(() => {
    const box = document.activeElement.getBoundingClientRect();
    const list = document.querySelector('[role="listbox"]').getBoundingClientRect();
    return { boxTop: box.top, boxBottom: box.bottom, listTop: list.top };
  });

async function openSalesPicker(page) {
  await page.goto("/sales");
  await page.getByLabel("Add item").click();
  await page.getByRole("option").first().waitFor();
}

test.describe("the item list under its box", () => {
  test.beforeEach(async ({ page }) => {
    await openAs(page);
    await page.setViewportSize({ width: 1100, height: 900 });
  });

  test("opens just beneath the box, not over it", async ({ page }) => {
    await openSalesPicker(page);
    const { boxBottom, listTop } = await geometry(page);
    expect(listTop).toBeGreaterThanOrEqual(boxBottom);
    expect(listTop - boxBottom).toBeLessThan(10);
  });

  test("follows the box when something above it renders late and pushes it down", async ({ page }) => {
    // The 2026-10-25 bug: the list was placed once, so anything rendering above the box afterwards
    // (here the offline banner, in real life "Numbered automatically." arriving) left it behind,
    // covering the box it belongs to. jsdom cannot show this: getBoundingClientRect is all zeros.
    await openSalesPicker(page);
    const before = await geometry(page);

    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await expect(page.getByText("You're offline.")).toBeVisible();

    // The box really did move, or this test proves nothing.
    await expect.poll(async () => (await geometry(page)).boxTop).toBeGreaterThan(before.boxTop + 10);
    await expect
      .poll(async () => {
        const { boxBottom, listTop } = await geometry(page);
        return listTop - boxBottom;
      })
      .toBeGreaterThanOrEqual(0);
    const after = await geometry(page);
    expect(after.listTop - after.boxBottom).toBeLessThan(10);
  });
});

// A phone is 360-390px wide. Beside the price the name was cut to about ten characters there.
for (const width of [360, 390]) {
  test.describe(`the item list on a ${width}px phone`, () => {
    test.beforeEach(async ({ page }) => {
      await openAs(page);
      await page.setViewportSize({ width, height: 800 });
    });

    // Any text in a row that is showing an ellipsis, wherever it sits in the markup: what matters
    // is that the cashier is looking at "Common N...", not which element was cut.
    const namesCutOff = (page) =>
      page.evaluate(() =>
        [...document.querySelectorAll('[role="option"] *')]
          .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth)
          .map((el) => el.textContent)
      );

    test("shows every item's whole name on Sales", async ({ page }) => {
      await openSalesPicker(page);
      await expect(page.getByRole("option")).toHaveCount(products.length);
      expect(await namesCutOff(page)).toEqual([]);
    });

    test("tells Common Nail 2in from Common Nail 3in on Purchases", async ({ page }) => {
      await page.goto("/purchases");
      await page.getByPlaceholder("Choose a supplier").click();
      await page.getByRole("option").first().click();
      await page.locator("#purchase-item-search").click();
      await page.getByRole("option").first().waitFor();

      expect(await namesCutOff(page)).toEqual([]);
      await expect(page.getByRole("option", { name: /Common Nail 2in/ })).toBeVisible();
      await expect(page.getByRole("option", { name: /Common Nail 3in/ })).toBeVisible();
    });
  });
}
