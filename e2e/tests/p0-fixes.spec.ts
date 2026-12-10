// P0-2 honest copy, P0-3 account shows the viewer's own real bookings.
import { test, expect } from "@playwright/test";
import { ACME, GLOBEX, uiLogin } from "../support/helpers";

const FALSE_PROMISES = /compare fares|live availability|seat choice|day-by-day|book in one place|book your next trip/i;

for (const host of [ACME, GLOBEX]) {
  test(`home copy makes no booking promise (${host})`, async ({ page }) => {
    await page.goto(`${host}/`);
    await expect(page.locator("body")).not.toContainText(FALSE_PROMISES);
    await expect(page.getByText(/coming soon/i).first()).toBeVisible();
  });
}

test("traveler's account lists exactly their own bookings", async ({ page }) => {
  await uiLogin(page, ACME, "traveler");
  await expect(page.getByTestId("booking-row")).toHaveCount(2); // seed: 2 for the traveler (the agent's is not shown)
});

test("agent's account shows only their own booking, not the whole tenant's", async ({ page }) => {
  await uiLogin(page, ACME, "agent");
  await expect(page.getByTestId("booking-row")).toHaveCount(1); // tenant has 3 in total
});
