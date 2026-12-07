import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { waitForAuthPageHydration } from "@/e2e/utils/auth.helper";
import { BasePage } from "./base.page";
/**
 * Page object for the Login/Register pages
 */
export class LoginPage extends BasePage {
	readonly heading: Locator;
	readonly emailInput: Locator;
	readonly passwordInput: Locator;
	readonly loginButton: Locator;
	readonly registerButton: Locator;
	readonly registerLink: Locator;
	readonly backToSignInLink: Locator;
	readonly providerOptions: Locator;
	readonly attemptError: Locator;
	constructor(page: Page) {
		super(page);
		this.heading = page.getByRole("heading", { level: 1 });
		this.emailInput = page.getByLabel("Email", { exact: true });
		this.passwordInput = page.getByLabel("Password", { exact: true });
		this.loginButton = page.getByRole("button", {
			name: "Sign in",
			exact: true,
		});
		this.registerButton = page.getByRole("button", {
			name: "Create account",
			exact: true,
		});
		this.registerLink = page.getByRole("link", { name: "Create an account" });
		this.backToSignInLink = page.getByRole("link", {
			name: "Back to sign in",
		});
		this.providerOptions = page.getByRole("group", {
			name: "Other sign-in options",
		});
		this.attemptError = page.getByRole("alert");
	}
	/**
	 * Navigate to the sign in page
	 */
	async goto(): Promise<void> {
		await this.navigateTo("/signin");
		await this.waitForFormReady();
	}
	/**
	 * Navigate to the register page
	 */
	async gotoRegister(): Promise<void> {
		await this.navigateTo("/register");
		await this.waitForFormReady();
	}
	/**
	 * Wait for the login form to be ready
	 */
	async waitForFormReady(): Promise<void> {
		await this.waitForLoadingComplete();
		await expect(this.emailInput).toBeVisible({ timeout: 15_000 });
		const path = await this.getCurrentPath();
		if (path === "/signin") {
			await waitForAuthPageHydration(this.page);
			await expect(this.loginButton).toBeVisible({ timeout: 15_000 });
			return;
		}
		await expect(this.registerButton).toBeVisible({ timeout: 15_000 });
	}
	/**
	 * Fill in the email field
	 */
	async fillEmail(email: string): Promise<void> {
		await this.emailInput.fill(email);
	}
	/**
	 * Fill in the password field
	 */
	async fillPassword(password: string): Promise<void> {
		await this.passwordInput.fill(password);
	}
	/**
	 * Click the login button
	 */
	async clickLogin(): Promise<void> {
		await this.loginButton.click();
	}
	/**
	 * Perform a complete login
	 */
	async login(email: string, password: string): Promise<void> {
		await this.fillEmail(email);
		await this.fillPassword(password);
		await this.clickLogin();
	}
	/**
	 * Check if login form is displayed
	 */
	async isLoginFormVisible(): Promise<boolean> {
		return this.isVisible(this.loginButton);
	}
	/**
	 * Expect a field to be marked invalid and described by its error.
	 */
	async expectFieldError(field: Locator, message: string): Promise<void> {
		await expect(field).toHaveAttribute("aria-invalid", "true");
		await expect(field).toHaveAccessibleDescription(message);
	}
	/**
	 * Click the register link
	 */
	async clickRegisterLink(): Promise<void> {
		await this.clickAndNavigate(this.registerLink);
	}
	/**
	 * Click back to sign in link (from register page)
	 */
	async clickBackToSignIn(): Promise<void> {
		await this.clickAndNavigate(this.backToSignInLink);
	}
	/**
	 * Check if we're on the register page
	 */
	async isRegisterPage(): Promise<boolean> {
		const path = await this.getCurrentPath();
		return path === "/register";
	}
	/**
	 * Check if the register button is visible (indicates register page)
	 */
	async isRegisterButtonVisible(): Promise<boolean> {
		return this.isVisible(this.registerButton);
	}
}

export default LoginPage;
