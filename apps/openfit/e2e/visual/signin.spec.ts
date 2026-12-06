import { expect, test } from "@playwright/test";

test("guest sign-in composition is ready for first-user bootstrap", async ({
	page,
}) => {
	await page.clock.setFixedTime(new Date("2026-04-08T12:00:00Z"));
	await page.addInitScript(() => localStorage.setItem("theme", "light"));
	await page.goto("/signin");

	await expect(page.locator("html")).toHaveClass(/\blight\b/);
	await expect(page.getByRole("button", { name: "Login" })).toBeEnabled();
	// The link appears only after the real provider-status response arrives.
	await expect(
		page.getByRole("link", { name: "Create an account" }),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: "OpenFit", exact: true }),
	).toBeVisible();
	await expect(page.getByText("OpenFit", { exact: true })).toHaveCount(2);
	await expect(
		page.getByRole("link", { name: "Browse exercises" }),
	).toBeVisible();
	await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(
		0,
	);
	// Wait for both lockups' shared SVG to be loaded before capturing.
	await page.evaluate(async () => {
		const logo = new Image();
		logo.src = "/logo.svg";
		await logo.decode();
	});
	await page.evaluate(() => document.fonts.ready.then(() => undefined));

	await expect(page).toHaveScreenshot("signin-first-user-light.png");
});
