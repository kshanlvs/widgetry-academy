// Students: login and logout, the dashboard's skill tests, and booking a free demo without leaving the page.
import { test, expect, signIn, USERS } from "../helpers";

test("the dashboard needs a login and brings people back to it", async ({ page }) => {
  await page.goto("/pages/dashboard.html");
  await expect(page).toHaveURL(/login\.html\?next=%2Fpages%2Fdashboard\.html/);
  await expect(page.locator("#form")).toBeVisible();
});

test("dashboard: skill tests open at their level, and logout leaves the dashboard", async ({ page, errors }) => {
  await signIn(page, USERS.seeker);
  await page.goto("/pages/dashboard.html");
  await expect(page.locator(".exam h3")).toHaveText(["Junior", "Mid level", "Senior"]);
  await expect(page.locator(".exam.reco a.btn")).toHaveAttribute("href", "/exam.html?level=junior");
  await expect(page.locator("#next h2")).toBeVisible();
  await page.locator("#logoutBtn").click();
  await expect(page).toHaveURL(/home=1/);
  expect(errors).toEqual([]);

  await signIn(page, USERS.seeker);
  await page.goto("/exam.html?level=junior");
  await expect(page.getByRole("button", { name: "Start the exam" })).toBeVisible();
});

test("login only returns to pages of this site", async ({ page }) => {
  await page.goto("/pages/login.html");
  const got = await page.evaluate(async () => {
    const { safeNext } = await import("/js/auth.js" as string);
    return ["/exam.html#claim", "//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", ""].map(x => safeNext(x));
  });
  expect(got).toEqual(["/exam.html#claim", ...Array(5).fill("/pages/dashboard.html")]);
});

test("a free demo is booked from the homepage in place", async ({ page, errors }) => {
  await page.goto("/?home=1");
  await page.locator(".hero .demo-wa").click();
  const d = page.getByRole("dialog", { name: "Book a free demo class" });
  await d.getByRole("button", { name: "Book my free demo" }).click();
  await expect(d.getByRole("alert")).toHaveText("Enter your name.");
  await d.getByLabel("Your name").fill("Kabir Roy");
  await d.getByLabel("WhatsApp number").fill("98765 12345");
  await d.getByRole("button", { name: "Weekend morning" }).click();
  await d.getByRole("button", { name: "Book my free demo" }).click();
  await expect(page.getByRole("heading", { name: "Your demo request is in" })).toBeVisible();
  expect(errors).toEqual([]);
});
