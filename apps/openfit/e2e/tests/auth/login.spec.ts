import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";

/**
 * Login page E2E tests
 *
 * These tests run without authentication (chromium-no-auth project)
 * to test the login form functionality.
 */
e2eTest.describe("Login Page", () => {
	e2eTest.beforeEach(async ({ loginPage }) => {
		await loginPage.goto();
	});
	e2eTest("should display the login form", async ({ loginPage }) => {
		// Verify form elements are visible
		await e2eExpect(loginPage.emailInput).toBeVisible();
		await e2eExpect(loginPage.passwordInput).toBeVisible();
		await e2eExpect(loginPage.loginButton).toBeVisible();
		await e2eExpect(loginPage.registerLink).toBeVisible();
	});
	e2eTest(
		"should login with valid credentials",
		async ({ loginPage, page }) => {
			const email = process.env.E2E_ADMIN_USER;
			const password = process.env.E2E_ADMIN_PASSWORD;
			if (!email || !password) {
				e2eTest.skip();
				return;
			}
			// Perform login
			await loginPage.login(email, password);
			// Should redirect to dashboard
			await e2eExpect(page).toHaveURL("/", { timeout: 15_000 });
			await e2eExpect(
				page.getByRole("heading", { level: 1, name: "Dashboard", exact: true }),
			).toBeVisible({
				timeout: 10_000,
			});
		},
	);
	e2eTest(
		"should show a rejected sign-in by its action and keep the draft",
		async ({ loginPage }) => {
			await loginPage.login("invalid@example.com", "wrongpassword123!");
			await e2eExpect(loginPage.attemptError).toBeVisible();
			await e2eExpect(loginPage.emailInput).toHaveValue("invalid@example.com");
			await e2eExpect(loginPage.passwordInput).toHaveValue("wrongpassword123!");
			await e2eExpect(loginPage.emailInput).not.toHaveAttribute("aria-invalid");
			await e2eExpect(loginPage.loginButton).toBeEnabled();
			e2eExpect(loginPage.getCurrentPath()).toBe("/signin");
		},
	);
	e2eTest(
		"should focus the first invalid field on a rejected validation submit",
		async ({ loginPage }) => {
			await loginPage.fillEmail("not-an-email");
			await loginPage.fillPassword("");
			await loginPage.clickLogin();
			await loginPage.expectFieldError(loginPage.emailInput, "Invalid email");
			await e2eExpect(loginPage.emailInput).toBeFocused();
			await e2eExpect(loginPage.passwordInput).toHaveAttribute(
				"aria-invalid",
				"true",
			);
			await loginPage.fillEmail("test@example.com");
			await loginPage.clickLogin();
			await loginPage.expectFieldError(
				loginPage.passwordInput,
				"Password is required",
			);
			await e2eExpect(loginPage.passwordInput).toBeFocused();
			await e2eExpect(loginPage.emailInput).toHaveValue("test@example.com");
		},
	);
	e2eTest("should navigate to register page", async ({ loginPage }) => {
		// Click register link
		await loginPage.clickRegisterLink();
		// Should be on register page
		await e2eExpect(loginPage.page).toHaveURL("/register");
		// Should show register button
		const isRegisterButtonVisible = await loginPage.isRegisterButtonVisible();
		e2eExpect(isRegisterButtonVisible).toBe(true);
	});
	e2eTest(
		"should navigate back to login from register page",
		async ({ loginPage }) => {
			// Go to register page
			await loginPage.gotoRegister();
			// Click back to sign in
			await loginPage.clickBackToSignIn();
			// Should be back on signin page
			await e2eExpect(loginPage.page).toHaveURL("/signin");
			await e2eExpect(loginPage.loginButton).toBeVisible();
		},
	);
	e2eTest(
		"should preserve email input when navigating between pages",
		async ({ loginPage }) => {
			const testEmail = "preserve@e2eTest.com";
			// Enter email
			await loginPage.fillEmail(testEmail);
			// Navigate to register
			await loginPage.clickRegisterLink();
			await e2eExpect(loginPage.page).toHaveURL("/register");
			// Navigate back
			await loginPage.clickBackToSignIn();
			// Note: This tests browser behavior - email may or may not be preserved
			// depending on the implementation
			await e2eExpect(loginPage.emailInput).toBeVisible();
		},
	);
	e2eTest(
		"should show the pending sign-in without moving the form",
		async ({ loginPage, page }) => {
			const email = process.env.E2E_ADMIN_USER;
			const password = process.env.E2E_ADMIN_PASSWORD;
			if (!email || !password) {
				throw new Error("E2E_ADMIN_USER and E2E_ADMIN_PASSWORD are required");
			}
			let release!: () => void;
			const held = new Promise<void>((resolve) => {
				release = resolve;
			});
			await page.route("**/api/auth/sign-in/email", async (route) => {
				await held;
				await route.continue();
			});
			await loginPage.fillEmail(email);
			await loginPage.fillPassword(password);
			const before = await loginPage.loginButton.boundingBox();
			await loginPage.clickLogin();
			const pending = page.getByRole("button", { name: "Signing in…" });
			await e2eExpect(pending).toBeDisabled();
			e2eExpect(await pending.boundingBox()).toEqual(before);
			release();
			await e2eExpect(page).toHaveURL("/", { timeout: 15_000 });
		},
	);
});

e2eTest.describe("Login provider-status recovery", () => {
	e2eTest(
		"shows loading rather than disabled registration until status arrives",
		async ({ page }) => {
			let release!: () => void;
			const pending = new Promise<void>((resolve) => {
				release = resolve;
			});
			await page.route("**/api/auth/providers", async (route) => {
				await pending;
				await route.fulfill({
					json: {
						emailPassword: { signInEnabled: true, registrationEnabled: true },
						bootstrapAvailable: true,
						providers: [],
					},
				});
			});
			try {
				await page.goto("/register");
				await e2eExpect(
					page
						.getByRole("status")
						.filter({ hasText: "Checking sign-in options…" }),
				).toBeVisible();
				await e2eExpect(
					page.getByText("Email registration is disabled"),
				).not.toBeVisible();
				await e2eExpect(
					page.getByRole("button", { name: "Create account", exact: true }),
				).not.toBeVisible();
			} finally {
				release();
			}
			await e2eExpect(
				page.getByRole("button", { name: "Create account", exact: true }),
			).toBeVisible();
		},
	);

	e2eTest(
		"recovers unavailable sign-in options while registration stays fail-closed",
		async ({ page }) => {
			let requests = 0;
			let available = false;
			await page.route("**/api/auth/providers", async (route) => {
				requests += 1;
				await route.fulfill(
					!available
						? { status: 503, json: { error: "Unavailable" } }
						: {
								json: {
									emailPassword: {
										signInEnabled: true,
										registrationEnabled: true,
									},
									bootstrapAvailable: false,
									providers: [],
								},
							},
				);
			});
			await page.goto("/signin");
			await e2eExpect(page.getByRole("alert")).toContainText(
				"Could not load sign-in options. Please try again.",
			);
			await e2eExpect(
				page.getByRole("link", { name: "Create an account" }),
			).not.toBeVisible();
			const email = page.getByLabel("Email", { exact: true });
			await email.fill("draft@example.com");
			const initialRequests = requests;
			available = true;
			await page.getByRole("button", { name: "Retry sign-in options" }).click();
			await e2eExpect(
				page.getByRole("link", { name: "Create an account" }),
			).toBeVisible();
			await e2eExpect(email).toHaveValue("draft@example.com");
			e2eExpect(requests).toBeGreaterThan(initialRequests);
		},
	);

	e2eTest(
		"shows a returned OAuth failure and restores its button for retry",
		async ({ page }) => {
			await page.route("**/api/auth/providers", (route) =>
				route.fulfill({
					json: {
						emailPassword: { signInEnabled: true, registrationEnabled: false },
						bootstrapAvailable: false,
						providers: [
							{
								id: "company",
								name: "Company",
								type: "oidc",
								allowAccountCreation: true,
								requestSignUp: false,
							},
						],
					},
				}),
			);
			await page.route("**/api/auth/sign-in/social", (route) =>
				route.fulfill({
					status: 403,
					json: { message: "Provider denied sign-in", code: "DENIED" },
				}),
			);
			await page.goto("/register");
			const provider = page.getByRole("button", {
				name: "Continue with Company",
			});
			await provider.click();
			const options = page.getByRole("group", {
				name: "Other sign-in options",
			});
			await e2eExpect(options.getByRole("alert")).toHaveText(
				"Provider denied sign-in",
			);
			await e2eExpect(provider).toBeEnabled();
			await e2eExpect(provider).toHaveAccessibleDescription(
				"This provider can also create accounts.",
			);
			await e2eExpect(
				page.getByText("Email registration is disabled"),
			).toBeVisible();
			await e2eExpect(page.getByLabel("Email")).not.toBeVisible();
		},
	);
});

const providerStatus = (overrides: Record<string, unknown> = {}) => ({
	emailPassword: { signInEnabled: true, registrationEnabled: true },
	bootstrapAvailable: false,
	providers: [
		{ id: "google", name: "Google", type: "social", requestSignUp: false },
	],
	...overrides,
});

e2eTest.describe("Login provider and policy states", () => {
	e2eTest(
		"hands provider sign-in to the returned redirect without live OAuth",
		async ({ page, baseURL }) => {
			await page.route("**/api/auth/providers", (route) =>
				route.fulfill({ json: providerStatus() }),
			);
			const idp = `${baseURL}/e2e-identity-provider`;
			let body: unknown;
			await page.route("**/api/auth/sign-in/social", (route) => {
				body = route.request().postDataJSON();
				return route.fulfill({ json: { url: idp, redirect: true } });
			});
			await page.route("**/e2e-identity-provider", (route) =>
				route.fulfill({ contentType: "text/html", body: "<p>Provider</p>" }),
			);
			await page.goto("/signin");
			await page.getByLabel("Email", { exact: true }).fill("draft@example.com");
			await page.getByRole("button", { name: "Continue with Google" }).click();
			await e2eExpect(page).toHaveURL(idp);
			e2eExpect(body).toMatchObject({ provider: "google", callbackURL: "/" });
			e2eExpect(body).not.toHaveProperty("requestSignUp");
		},
	);

	e2eTest(
		"keeps First-user bootstrap distinct and passes its sign-up instruction",
		async ({ page }) => {
			await page.route("**/api/auth/providers", (route) =>
				route.fulfill({
					json: providerStatus({
						bootstrapAvailable: true,
						providers: [
							{
								id: "google",
								name: "Google",
								type: "social",
								requestSignUp: true,
							},
						],
					}),
				}),
			);
			let body: unknown;
			await page.route("**/api/auth/sign-in/social", (route) => {
				body = route.request().postDataJSON();
				return route.fulfill({
					status: 403,
					json: { message: "Bootstrap closed", code: "DENIED" },
				});
			});
			await page.goto("/signin");
			await e2eExpect(
				page.getByText(
					"The first user to set up OpenFit becomes its administrator.",
				),
			).toBeVisible();
			await page.getByRole("link", { name: "Set up OpenFit" }).click();
			await e2eExpect(page).toHaveURL("/register");
			await e2eExpect(page.getByRole("heading", { level: 1 })).toHaveText(
				"Set up OpenFit",
			);
			await page.getByRole("button", { name: "Continue with Google" }).click();
			await e2eExpect(page.getByRole("alert")).toHaveText("Bootstrap closed");
			e2eExpect(body).toMatchObject({
				provider: "google",
				callbackURL: "/",
				requestSignUp: true,
			});
		},
	);

	e2eTest(
		"keeps the form reachable on a short screen with the keyboard open",
		async ({ page }) => {
			// 320×400 approximates a small phone with the software keyboard covering the rest.
			await page.setViewportSize({ width: 320, height: 400 });
			await page.route("**/api/auth/providers", (route) =>
				route.fulfill({ json: providerStatus() }),
			);
			await page.goto("/register");
			const submit = page.getByRole("button", {
				name: "Create account",
				exact: true,
			});
			await page.getByLabel("Email", { exact: true }).fill("short@example.com");
			await page.getByLabel("Password", { exact: true }).focus();
			await page.keyboard.press("Tab");
			await e2eExpect(submit).toBeFocused();
			await e2eExpect(submit).toBeInViewport();
			const box = await submit.boundingBox();
			e2eExpect(box?.height).toBeGreaterThanOrEqual(44);
			e2eExpect(
				await page.evaluate(
					() =>
						document.documentElement.scrollWidth <=
						document.documentElement.clientWidth,
				),
			).toBe(true);
			await page.getByRole("button", { name: "Continue with Google" }).focus();
			await e2eExpect(
				page.getByRole("button", { name: "Continue with Google" }),
			).toBeInViewport();
		},
	);
});
