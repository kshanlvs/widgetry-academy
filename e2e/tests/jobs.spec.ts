// Job seekers: browse, search and filter jobs, open one and see how to apply. Employers: post a job; it goes live after review.
import { test, expect, api, signIn, USERS } from "../helpers";

test("jobs list shows live jobs, featured first", async ({ page, errors }) => {
  await page.goto("/jobs.html?cat=all");
  const cards = page.locator("#results .jcard");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("Flutter Developer");
  await expect(cards.first()).toContainText("Featured");
  expect(errors).toEqual([]);
});

test("search and filters narrow the list", async ({ page }) => {
  await page.goto("/jobs.html?cat=all");
  await page.fill("#q", "intern");
  await page.press("#q", "Enter");
  await expect(page.locator("#results .jcard")).toHaveCount(1);
  await expect(page.locator("#results .jcard")).toContainText("Nimbus Apps");
  await page.fill("#q", "");
  await page.press("#q", "Enter");
  await page.selectOption("#fMode", "remote");
  await expect(page.locator("#results .jcard")).toHaveCount(1);
  await page.goto("/jobs.html?cat=android");
  await expect(page.locator("#results .jcard")).toHaveCount(1);
  await expect(page.locator("#results .jcard")).toContainText("Kite Mobile");
});

test("a job page shows the details and how to apply", async ({ page, errors }) => {
  await page.goto("/jobs.html?cat=all");
  await page.locator("#results .jcard", { hasText: "Flutter Developer" }).click();
  await expect(page).toHaveURL(/job\.html\?id=/);
  await expect(page.locator("h1")).toContainText("Flutter Developer");
  await expect(page.getByRole("link", { name: /Apply on company site/ })).toHaveAttribute("href", "https://example.com/careers");
  // Google for Jobs reads this
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.map(t => JSON.parse(t)).some(j => j["@type"] === "JobPosting")).toBe(true);
  expect(errors).toEqual([]);
});

test("city and role landing pages list matching jobs", async ({ page }) => {
  await page.goto("/mobile-developer-jobs-bengaluru.html");
  await expect(page.locator("body")).toContainText("Kite Mobile");
  await page.goto("/flutter-internships.html");
  await expect(page.locator("body")).toContainText("Nimbus Apps");
});

test("an employer posts a job; it is reviewed, then goes live", async ({ page, errors }) => {
  await signIn(page, USERS.employer);
  await page.goto("/post-job.html");
  await page.fill("#companyName", "E2E Studio");
  await page.fill("#companyWebsite", "https://e2e-studio.example.com");
  await page.fill("#title", "Senior Flutter Engineer");
  await page.selectOption("#jobType", "full_time");
  await page.selectOption("#workMode", "remote");
  await page.selectOption("#level", "senior");
  await page.fill("#salaryMin", "120000");
  await page.fill("#salaryMax", "180000");
  await page.fill("#description", "Lead our Flutter team building a fintech app used by a million people. Own architecture with Bloc and clean architecture, mentor juniors, review code and ship weekly releases to both stores.");
  await page.fill("#applyUrl", "https://e2e-studio.example.com/jobs/1");
  await page.fill("#contactName", "Asha");
  await page.fill("#contactEmail", "asha@e2e-studio.example.com");
  // At least one skill
  await page.fill("#skillOther", "Flutter");
  await page.click("#bAddSkill");
  await page.click("#bSubmit");
  await expect(page.locator("#err")).toContainText("accept the Terms");
  await page.check("#agree");
  await page.click("#bSubmit");
  await expect(page).toHaveURL(/employer\.html/);
  await expect(page.locator("#flash")).toContainText("sent for review");
  await expect(page.locator(".ejob", { hasText: "Senior Flutter Engineer" })).toContainText("In review");
  expect(errors).toEqual([]);

  // Not public until reviewed
  const pending = await api("GET", "/admin/jobs?status=pending", undefined, USERS.admin);
  const job = (pending.body.items as any[]).find(j => j.title === "Senior Flutter Engineer");
  expect(job, "the job waits for review").toBeTruthy();
  await page.goto("/jobs.html?cat=all&q=E2E");
  await expect(page.locator("#results .jcard")).toHaveCount(0);

  expect((await api("PATCH", `/admin/jobs/${job.id}`, { status: "approved" }, USERS.admin)).status).toBe(200);
  await page.goto("/jobs.html?cat=all&q=E2E");
  await expect(page.locator("#results .jcard")).toHaveCount(1);
});

test("a live job stays up while changes are reviewed; closed jobs can be reposted; a draft survives a refresh", async ({ page, errors }) => {
  await signIn(page, USERS.employer);
  const form = { companyName: "E2E Repost", title: "Flutter Repost Dev", jobType: "full_time", workMode: "remote", level: "mid", applyUrl: "https://e2e-studio.example.com/jobs/2", contactEmail: "asha@e2e-studio.example.com", skills: ["Flutter"],
    description: "Build and ship features for our Flutter app with Bloc and REST APIs, write tests and work with our design team every sprint.", agree: true };
  const { body: { id } } = await api("POST", "/jobs", form, USERS.employer);
  await api("PATCH", `/admin/jobs/${id}`, { status: "approved" }, USERS.admin);

  await page.goto("/employer.html");
  const row = page.locator(".ejob", { hasText: "Flutter Repost" });
  await expect(row).toContainText("Live");
  await row.getByRole("link", { name: "Edit" }).click();
  await expect(page.locator("#editTitle")).toHaveText("Flutter Repost Dev");
  await page.fill("#title", "Flutter Repost Lead");
  await page.check("#agree");
  await page.click("#bSubmit");
  await expect(row).toContainText("Your changes are in review");
  expect((await api("GET", `/jobs/${id}`)).body.title).toBe("Flutter Repost Dev");

  const card = (await api("GET", "/admin/jobs?status=pending&q=Repost", undefined, USERS.admin)).body.items[0];
  expect((await api("POST", `/admin/jobs/${id}/edit`, { approve: true, rev: card.edit.rev }, USERS.admin)).status).toBe(200);
  expect((await api("GET", `/jobs/${id}`)).body.title).toBe("Flutter Repost Lead");

  await page.reload();
  await row.getByRole("button", { name: "Mark as filled" }).click();
  await page.click("#dGo");
  await expect(row).toContainText("Closed because you hired someone");
  await row.getByRole("button", { name: "Repost" }).click();
  await page.click("#dGo");
  await expect(page.locator("#dErr")).toContainText("accept the Terms");
  await page.check("#dAgree");
  await page.click("#dGo");
  await expect(row).toContainText("In review");
  await row.getByRole("link", { name: "Post similar" }).click();
  await expect(page.locator("#title")).toHaveValue("Flutter Repost Lead");
  await expect(page.locator("#bSubmit")).toHaveText("Submit for review");

  await page.goto("/post-job.html");
  await page.fill("#title", "Half-written job");
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator("#title")).toHaveValue("Half-written job");
  expect(errors).toEqual([]);
  await page.goto("/employer.html");
  await row.getByRole("button", { name: "Delete" }).click();
  await page.click("#dGo");
  await expect(row).toHaveCount(0);
});

test("employers have their own login; views and apply clicks are counted for them", async ({ page, errors }) => {
  await page.goto("/?home=1");
  await page.locator("#navlinks").getByRole("link", { name: "Employer login" }).click();
  await expect(page.locator("h1:visible")).toHaveText("Employer login");
  await page.getByRole("link", { name: "Log in with email" }).click();
  await expect(page.locator("#title")).toHaveText("Employer login");

  const { body: { id } } = await api("POST", "/jobs", { companyName: "E2E Counts", title: "Counted Flutter Dev", jobType: "full_time", workMode: "remote", level: "mid", applyEmail: "jobs@e2e-studio.example.com", contactEmail: "asha@e2e-studio.example.com", skills: ["Flutter"],
    description: "Build and ship features for our Flutter app with Bloc and REST APIs, write tests and work with our design team every sprint.", agree: true }, USERS.employer);
  await api("PATCH", `/admin/jobs/${id}`, { status: "approved" }, USERS.admin);
  await page.goto(`/job.html?id=${id}`);
  await page.getByRole("link", { name: "Apply by email" }).dispatchEvent("click");
  await page.waitForTimeout(500);
  await page.reload();   // the same visit counts once
  await page.waitForTimeout(500);
  await signIn(page, USERS.employer);
  await page.goto(`/job.html?id=${id}`);   // the employer's own visit doesn't count
  await page.waitForTimeout(500);
  await page.goto("/employer.html");
  const stats = page.locator(".ejob", { hasText: "Counted Flutter Dev" }).locator(".estats");
  await expect(stats).toContainText(/Views\s*1\s*Apply clicks\s*1/);
  // The plain homepage brings an employer back to their jobs
  await page.goto("/");
  await expect(page).toHaveURL(/employer\.html/);
  expect(errors).toEqual([]);
  await api("DELETE", `/my/jobs/${id}`, undefined, USERS.employer);
});

test("the job form asks for the emailed code, then submits by itself", async ({ page, errors }) => {
  // The test server has no email, so the code steps are answered here
  let confirmed = false;
  const json = (r: any, status: number, body: unknown) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/jobs", r => r.request().method() === "POST" && !confirmed ? json(r, 428, { error: "Confirm", details: { verifyEmail: "asha@e2e-code.example.com" } }) : r.continue());
  await page.route("**/api/my/email-code", r => json(r, 200, { sent: true, waitSeconds: 60 }));
  await page.route("**/api/my/email-code/check", r => {
    if (r.request().postDataJSON().code !== "123456") return json(r, 400, { error: "That code isn't right. Check the email and try again." });
    confirmed = true; return json(r, 200, { verified: true });
  });
  await signIn(page, USERS.employer);
  await page.goto("/post-job.html");
  await page.fill("#companyName", "E2E Code"); await page.fill("#title", "Flutter Code Dev");
  await page.selectOption("#workMode", "remote");
  await page.fill("#description", "Build and ship features for our Flutter app with Bloc and REST APIs, write tests and work with our design team every sprint.");
  await page.fill("#applyUrl", "https://e2e-code.example.com/jobs/1"); await page.fill("#contactEmail", "asha@e2e-code.example.com");
  await page.check("#agree"); await page.click("#bSubmit");
  await expect(page.locator("#cEmail")).toHaveText("asha@e2e-code.example.com");
  await expect(page.locator("#cAgain")).toBeDisabled();
  await page.fill("#cCode", "000000"); await page.click("#cGo");
  await expect(page.locator("#cErr")).toContainText("isn't right");
  await page.click("#cOther");
  await expect(page.locator("#err")).toContainText("Nothing you typed is lost");
  await page.click("#bSubmit");
  await page.fill("#cCode", "123 456"); await page.click("#cGo");
  await expect(page).toHaveURL(/employer\.html/);
  const row = page.locator(".ejob", { hasText: "Flutter Code Dev" });
  await expect(row).toContainText("In review");
  expect(errors.filter(e => !/428|400/.test(e))).toEqual([]);
  await row.getByRole("button", { name: "Delete" }).click(); await page.click("#dGo");
  await expect(row).toHaveCount(0);
});
