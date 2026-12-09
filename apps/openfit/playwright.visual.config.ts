import { defineConfig } from "@playwright/test";
import { visualBrowserOptions } from "./visual-browser-options.mjs";

if (!process.env.VITE_APP_URL) {
	throw new Error("Start the app visual suite with scripts/visual-test.sh app");
}
const appURL = new URL(process.env.VITE_APP_URL);

export default defineConfig({
	testDir: "./e2e/visual",
	outputDir: "./visual-results/app",
	snapshotPathTemplate:
		"{testDir}/__screenshots__/{projectName}/{testFilePath}/{arg}{ext}",
	updateSnapshots: "none",
	forbidOnly: true,
	workers: 1,
	reporter: "list",
	use: {
		...visualBrowserOptions,
		baseURL: appURL.origin,
		browserName: "chromium",
		// Paint whole raster tiles instead of reusing partial tiles across layout updates.
		launchOptions: { args: ["--disable-gpu", "--disable-partial-raster"] },
		colorScheme: "light",
		serviceWorkers: "block",
		trace: "retain-on-failure",
	},
	projects: [
		{
			name: "chromium-desktop-1280",
			use: { viewport: { width: 1280, height: 800 } },
		},
		{
			name: "chromium-phone-390",
			use: {
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			},
		},
	],
	expect: {
		toHaveScreenshot: {
			animations: "disabled",
			caret: "hide",
			threshold: 0,
			maxDiffPixels: 0,
		},
	},
	webServer: {
		command: "bun run db:migrate && exec bun .output/server/index.mjs",
		url: new URL("/health/ready", appURL).href,
		reuseExistingServer: false,
		env: { HOST: appURL.hostname, PORT: appURL.port },
	},
});
