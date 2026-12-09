import fs from "node:fs/promises";
import path from "node:path";
import { expect, test as setup } from "@playwright/test";
import { waitForAuthPageHydration } from "@/e2e/utils/auth.helper";

const authFile = path.join(import.meta.dirname, ".auth/user.json");

/**
 * Authentication setup for E2E tests
 *
 * This setup runs once before all test projects that depend on it.
 * It logs in as the admin user (created by db:seed) and saves the
 * storage state (cookies, local storage) to be reused by all
 * authenticated tests.
 *
 * Credentials come from E2E_ADMIN_USER and E2E_ADMIN_PASSWORD, which
 * playwright.config.ts derives from the seeded admin in .env.local
 * (OPENFIT_ADMIN_USER and OPENFIT_ADMIN_PASSWORD_FILE) when unset.
 */
setup("authenticate", async ({ page }) => {
	const adminUser = process.env.E2E_ADMIN_USER;
	const adminPassword = process.env.E2E_ADMIN_PASSWORD;

	if (!adminUser || !adminPassword) {
		throw new Error(
			"E2E_ADMIN_USER and E2E_ADMIN_PASSWORD are required: set them, or set OPENFIT_ADMIN_USER and OPENFIT_ADMIN_PASSWORD_FILE in .env.local",
		);
	}

	await fs.mkdir(path.dirname(authFile), { recursive: true });

	await page.goto("/signin");
	await waitForAuthPageHydration(page);

	// Fill in credentials
	await page.getByLabel("Email", { exact: true }).fill(adminUser);
	await page.getByLabel("Password", { exact: true }).fill(adminPassword);

	// Submit the form
	await page.getByRole("button", { name: "Sign in", exact: true }).click();

	// Wait for dashboard content
	await expect(
		page.getByRole("heading", { level: 1, name: "Dashboard", exact: true }),
	).toBeVisible({
		timeout: 30_000,
	});

	// Save storage state for reuse
	await page.context().storageState({ path: authFile });
});
