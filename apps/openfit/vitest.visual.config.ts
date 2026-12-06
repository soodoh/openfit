import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const outputDir = "visual-results/components";

export default defineConfig({
	plugins: [tailwindcss(), react()],
	resolve: { tsconfigPaths: true },
	test: {
		include: ["visual/components/**/*.visual.tsx"],
		update: "none",
		attachmentsDir: outputDir,
		reporters: ["default", ["html", { outputDir, singleFile: true }]],
		browser: {
			enabled: true,
			headless: true,
			provider: playwright({
				contextOptions: {
					colorScheme: "dark",
					deviceScaleFactor: 1,
					locale: "en-US",
					timezoneId: "UTC",
				},
			}),
			instances: [{ browser: "chromium" }],
			viewport: { width: 1280, height: 800 },
			expect: {
				toMatchScreenshot: {
					comparatorName: "pixelmatch",
					comparatorOptions: {
						threshold: 0,
						includeAA: true,
					},
				},
			},
		},
	},
});
