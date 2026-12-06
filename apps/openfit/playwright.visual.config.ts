import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3200";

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
		baseURL,
		browserName: "chromium",
		deviceScaleFactor: 1,
		locale: "en-US",
		timezoneId: "UTC",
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
		command: "bun run db:migrate && exec bun run start",
		url: `${baseURL}/api/health`,
		reuseExistingServer: false,
		env: { HOST: "127.0.0.1", PORT: "3200" },
	},
});
