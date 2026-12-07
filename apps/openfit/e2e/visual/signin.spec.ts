import { expect, type Page, test } from "@playwright/test";
import {
	preferTheme,
	settle as settleTheme,
	type Theme,
} from "@/e2e/visual/visual-fixture";

async function prepare(page: Page, theme: Theme) {
	await page.clock.setFixedTime(new Date("2026-04-08T12:00:00Z"));
	await preferTheme(page, theme);
}

async function settle(page: Page, theme: Theme) {
	await expect(page.getByText("OpenFit", { exact: true })).toHaveCount(2);
	await expect(
		page.getByRole("link", { name: "Browse exercises" }),
	).toBeVisible();
	await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(
		0,
	);
	// Both lockups share the logo the settle step decodes.
	await settleTheme(page, theme);
}

test("phone email-first Sign in card at First-user bootstrap", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The phone lane owns the email-first card",
	);
	await prepare(page, "light");
	await page.goto("/signin");

	await expect(
		page.getByRole("button", { name: "Sign in", exact: true }),
	).toBeEnabled();
	// The bootstrap notice and link appear only after the real provider-status response.
	await expect(
		page.getByText(
			"The first user to set up OpenFit becomes its administrator.",
		),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: "Set up OpenFit" }),
	).toBeVisible();
	await settle(page, "light");

	await expect(page).toHaveScreenshot("signin-first-user-light.png", {
		fullPage: true,
	});
});

test("desktop Register with email registration disabled and named providers", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"The desktop lane owns the provider policy state",
	);
	await prepare(page, "dark");
	await page.route("**/api/auth/providers", (route) =>
		route.fulfill({
			json: {
				emailPassword: { signInEnabled: true, registrationEnabled: false },
				bootstrapAvailable: false,
				providers: [
					{
						id: "google",
						name: "Google",
						type: "social",
						requestSignUp: false,
					},
					{
						id: "club",
						name: "Training Club SSO",
						type: "oidc",
						allowAccountCreation: true,
						requestSignUp: false,
					},
				],
			},
		}),
	);
	await page.goto("/register");

	await expect(page.getByText("Email registration is disabled")).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Continue with Training Club SSO" }),
	).toBeEnabled();
	await settle(page, "dark");

	await expect(page).toHaveScreenshot("register-closed-providers-dark.png");
});
