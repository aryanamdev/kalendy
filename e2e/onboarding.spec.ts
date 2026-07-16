import { test, expect } from "@playwright/test";
import { waitForEmailLink } from "./utils/mailbox";

/**
 * ARCHITECTURE.md §15's critical journey: register → verify (via the test mailbox, not a real
 * inbox) → create organization → invite a teammate → teammate accepts → owner views the audit
 * log showing both actions.
 */
test("register, verify, create an org, invite a teammate, and the invite is accepted", async ({
  browser,
}) => {
  const stamp = Date.now().toString(36);
  const ownerEmail = `owner-${stamp}@e2e.test`;
  const staffEmail = `staff-${stamp}@e2e.test`;
  const password = "correct-horse-battery-staple-93!";
  const orgName = `E2E Salon ${stamp}`;

  const ownerContext = await browser.newContext();
  const owner = await ownerContext.newPage();

  await test.step("register the owner", async () => {
    await owner.goto("/register");
    await owner.getByLabel("Full name").fill("Owner E2E");
    await owner.getByLabel("Email").fill(ownerEmail);
    await owner.getByLabel("Password").fill(password);
    await owner.getByRole("button", { name: "Create account" }).click();
    await owner.waitForURL(/\/onboarding/);
  });

  await test.step("verify the owner's email via the test mailbox", async () => {
    const verifyUrl = await waitForEmailLink(ownerEmail);
    await owner.goto(verifyUrl);
    await expect(owner.getByText("Your email is verified")).toBeVisible();
  });

  await test.step("create the organization", async () => {
    await owner.goto("/onboarding");
    await owner.getByLabel("Business name").fill(orgName);
    await owner.getByRole("button", { name: "Create organization" }).click();
    await owner.waitForURL(/\/team/);
    await expect(owner.getByText("Owner E2E")).toBeVisible();
  });

  await test.step("invite a teammate", async () => {
    await owner.getByRole("button", { name: "Invite" }).click();
    await owner.locator("#invite-email").fill(staffEmail);
    await owner.locator("#invite-role").click();
    await owner.getByRole("option").first().click();
    await owner.getByRole("button", { name: "Send invite" }).click();
    await expect(owner.getByText(staffEmail)).toBeVisible();
    await expect(owner.getByText("Pending")).toBeVisible();
  });

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();

  await test.step("teammate registers and accepts the invite", async () => {
    const inviteUrl = await waitForEmailLink(staffEmail);
    await staff.goto(inviteUrl);
    await staff.getByText("Sign up", { exact: true }).click();
    await staff.waitForURL(/\/register/);
    await staff.getByLabel("Full name").fill("Staff E2E");
    await staff.getByLabel("Email").fill(staffEmail);
    await staff.getByLabel("Password").fill(password);
    await staff.getByRole("button", { name: "Create account" }).click();
    await staff.waitForURL(/\/invite\//);
    await staff.getByRole("button", { name: "Accept invite" }).click();
    await staff.waitForURL(/\/team/);
    await expect(staff.getByText("Staff E2E")).toBeVisible();
  });

  await test.step("owner sees both actions in the audit log", async () => {
    await owner.goto("/settings/audit-log");
    await expect(owner.getByText("organization.created")).toBeVisible();
    await expect(owner.getByText("member.invited")).toBeVisible();
    await expect(owner.getByText("member.joined")).toBeVisible();
  });
});
