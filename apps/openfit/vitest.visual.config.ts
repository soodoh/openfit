import { availableParallelism } from "node:os";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { visualBrowserOptions } from "./visual-browser-options.mjs";

const outputDir = "visual-results/components";

export default defineConfig({
	plugins: [tailwindcss(), react()],
	resolve: { tsconfigPaths: true },
	test: {
		// Several agent worktrees run suites on one host at once.
		maxWorkers: Math.max(1, Math.min(availableParallelism() - 1, 6)),
		include: ["visual/components/**/*.visual.tsx"],
		setupFiles: [
			"visual/components/setup.ts",
			"src/test/hide-vite-error-overlay.ts",
		],
		update: "none",
		attachmentsDir: outputDir,
		reporters: ["default", ["html", { outputDir, singleFile: true }]],
		browser: {
			enabled: true,
			headless: true,
			provider: playwright({
				// Paint whole raster tiles instead of reusing partial tiles across layout updates.
				launchOptions: { args: ["--disable-partial-raster"] },
				contextOptions: {
					...visualBrowserOptions,
					colorScheme: "dark",
				},
			}),
			instances: [{ browser: "chromium" }],
			// With `setupFiles`, keeps Vite's error overlay from blocking other
			// files' tests; see the `unit-browser` project in vitest.config.ts.
			orchestratorScripts: [{ src: "./src/test/hide-vite-error-overlay.ts" }],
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
