import { expect, type Page, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

async function expectChrome(page: Page, mode: "light" | "dark") {
	await expect(page.locator("html")).toHaveCSS("color-scheme", mode);
	await expect(page.getByRole("banner")).toHaveCSS(
		"background-color",
		mode === "light" ? "rgb(255, 255, 255)" : "rgb(36, 30, 51)",
	);
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
		"content",
		mode === "light" ? /^#(?:fff|ffffff)$/i : "#241e33",
	);
}

test("the selected theme controls chrome; System follows live OS changes", async ({
	page,
}) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/signin");
	await expectChrome(page, "dark");

	for (const [choice, os, resolved] of [
		["Light", "dark", "light"],
		["Dark", "light", "dark"],
		["System", "light", "light"],
	] as const) {
		await page.emulateMedia({ colorScheme: os });
		await expect(
			page.getByRole("button", { name: "Sign in", exact: true }),
		).toBeEnabled();
		await page.getByRole("button", { name: "Change theme" }).click();
		await page.getByRole("menuitemradio", { name: choice }).click();
		await expectChrome(page, resolved);
		await page.reload();
		await expectChrome(page, resolved);
	}

	await page.emulateMedia({ colorScheme: "dark" });
	await expectChrome(page, "dark");
	await page.emulateMedia({ colorScheme: "light" });
	await expectChrome(page, "light");
});

test("registration uses local Spotter and Plus Jakarta Sans with fixed install artwork", async ({
	page,
	request,
	baseURL,
}) => {
	const requests: string[] = [];
	const missingAssets: string[] = [];
	page.on("request", (entry) => requests.push(entry.url()));
	page.on("response", (response) => {
		if (
			response.status() >= 400 &&
			new URL(response.url()).pathname.startsWith("/assets/")
		) {
			missingAssets.push(response.url());
		}
	});
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/register");
	const backToSignIn = page.getByRole("link", { name: "Back to sign in" });
	await expect(backToSignIn).toBeVisible();
	await expect(page.getByText("OpenFit", { exact: true })).toHaveCount(2);
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	await expect(backToSignIn).toHaveCSS(
		"font-family",
		/^"?Plus Jakarta Sans Variable"?, system-ui, sans-serif$/,
	);
	expect(missingAssets).toEqual([]);
	expect(requests.filter((url) => !url.startsWith(`${baseURL}/`))).toEqual([]);
	expect(requests.filter((url) => url.endsWith(".woff2"))).toEqual([
		expect.stringMatching(/plus-jakarta-sans-latin-wght-normal[^/]*\.woff2$/),
	]);
	const manifest = await request.get("/manifest.webmanifest");
	const icons = [
		{
			src: "/icon-192.png",
			sizes: "192x192",
			type: "image/png",
			purpose: "any",
		},
		{
			src: "/icon-512.png",
			sizes: "512x512",
			type: "image/png",
			purpose: "any",
		},
		{
			src: "/icon-maskable-512.png",
			sizes: "512x512",
			type: "image/png",
			purpose: "maskable",
		},
	];
	expect(await manifest.json()).toMatchObject({
		theme_color: "#ffffff",
		background_color: "#f4f1fa",
		icons,
	});
	const touchIcon = page.locator('link[rel="apple-touch-icon"]');
	await expect(touchIcon).toHaveAttribute("href", "/apple-touch-icon.png");
	for (const { src, sizes } of [
		...icons,
		{ src: "/apple-touch-icon.png", sizes: "180x180" },
	]) {
		const size = await page.evaluate(async (src) => {
			const image = new Image();
			image.src = src;
			await image.decode();
			return `${image.naturalWidth}x${image.naturalHeight}`;
		}, src);
		expect(size, src).toBe(sizes);
	}
	const license = await request.get("/licenses/plus-jakarta-sans-OFL.txt");
	expect(license.ok()).toBe(true);
	expect(await license.text()).toContain("SIL OPEN FONT LICENSE");
});
