import { randomUUID } from "node:crypto";
import { expect, test } from "@/e2e/fixtures/base.fixture";
import { logout } from "@/e2e/utils/auth.helper";

const destinations = [
	["Routines", "/routines"],
	["Exercises", "/exercises"],
	["Logs", "/logs"],
	["Dashboard", "/"],
] as const;

for (const width of [320, 1280]) {
	test(`keeps the four destinations reachable at ${width}px`, async ({
		page,
		hasTouch,
		dashboardPage,
	}) => {
		await page.setViewportSize({ width, height: 640 });
		await page.goto("/");
		const nav = page.getByRole("navigation", { name: "Primary" });
		await expect(nav.getByRole("link")).toHaveCount(4);
		for (const [name, path] of destinations) {
			const link = nav.getByRole("link", { name, exact: true });
			if (width === 320) {
				const box = await link.boundingBox();
				if (!box) throw new Error(`${name} is not visible`);
				expect(box.width).toBeGreaterThanOrEqual(44);
				expect(box.height).toBeGreaterThanOrEqual(44);
				expect(box.x).toBeGreaterThanOrEqual(0);
				expect(box.x + box.width).toBeLessThanOrEqual(width);
			}
			if (hasTouch) await link.tap();
			else await link.click();
			await expect(page).toHaveURL(path);
			await expect(link).toHaveAttribute("aria-current", "page");
			await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
		}

		await expect(dashboardPage.progress).toBeVisible();
		await page.evaluate(() =>
			window.scrollTo(0, document.documentElement.scrollHeight),
		);
		await expect
			.poll(() => page.evaluate(() => window.scrollY))
			.toBeGreaterThan(0);
		await expect(nav).toBeInViewport();
		// The page reserves space so its last section clears the phone tabs.
		const [content, tabs] = await Promise.all([
			dashboardPage.progress.boundingBox(),
			nav.boundingBox(),
		]);
		if (!content || !tabs) throw new Error("Missing progress or tabs");
		if (width === 320) {
			expect(content.y + content.height).toBeLessThanOrEqual(tabs.y);
		}
	});
}

test("Account offers the Admin destination to an administrator", async ({
	page,
}) => {
	await page.goto("/");
	const account = page.getByRole("button", { name: "Account" });
	await account.press("Enter");
	const admin = page.getByRole("menuitem", { name: "Admin" });
	await expect(admin).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(account).toBeFocused();
	await account.click();
	await admin.click();
	await expect(page).toHaveURL("/admin");
});

test("regular Account saves theme overrides, follows System and signs out to guest chrome", async ({
	page,
	baseURL,
}) => {
	await page.context().clearCookies();
	const registration = await page.request.post("/api/auth/sign-up/email", {
		headers: { origin: baseURL ?? "" },
		data: {
			name: "Shell Tester",
			email: `shell-${randomUUID()}@example.com`,
			password: "shell-test-only-password",
		},
	});
	await expect(registration).toBeOK();
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/exercises");
	const html = page.locator("html");
	const account = page.getByRole("button", { name: "Account", exact: true });
	const resume = page.getByRole("link", {
		name: "Resume workout",
		exact: true,
	});
	await expect(account).toBeVisible();
	await expect(resume).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Change theme" })).toHaveCount(
		0,
	);
	await account.click();
	await expect(
		page.getByRole("menuitemradio", { name: "System" }),
	).toBeEnabled();
	await expect(page.getByRole("menuitem", { name: "Admin" })).toHaveCount(0);
	await page.getByRole("menuitem", { name: "Profile" }).click();
	const profile = page.getByRole("dialog", { name: "Profile", exact: true });
	await expect(profile).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(profile).toBeHidden();
	await expect(account).toBeFocused();

	for (const [name, os, resolved] of [
		["Light", "dark", "light"],
		["Dark", "light", "dark"],
		["System", "light", "light"],
	] as const) {
		await page.emulateMedia({ colorScheme: os });
		await account.click();
		const persisted = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === "/api/user-profile" &&
				response.request().method() === "PATCH",
		);
		await page.getByRole("menuitemradio", { name, exact: true }).click();
		const response = await persisted;
		expect(response.ok()).toBe(true);
		expect(await response.json()).toMatchObject({ theme: name.toLowerCase() });
		await expect(html).toHaveCSS("color-scheme", resolved);
		await page.reload();
		await account.click();
		await expect(
			page.getByRole("menuitemradio", { name, checked: true }),
		).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(html).toHaveCSS("color-scheme", resolved);
	}
	await page.emulateMedia({ colorScheme: "dark" });
	await expect(html).toHaveCSS("color-scheme", "dark");
	await page.emulateMedia({ colorScheme: "light" });
	await expect(html).toHaveCSS("color-scheme", "light");
	await expect(resume).toHaveCount(0);

	await logout(page);
	const nav = page.getByRole("navigation", { name: "Primary" });
	await expect(nav).toHaveCount(0);
	await expect(account).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Change theme" }),
	).toBeVisible();
	await page
		.getByRole("link", { name: "Browse exercises", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: "Exercises", exact: true }),
	).toBeVisible();
	await expect(nav).toHaveCount(0);
	await expect(resume).toHaveCount(0);
});
