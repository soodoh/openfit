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
		include: ["visual/components/**/*.visual.tsx"],
		update: "none",
		attachmentsDir: outputDir,
		reporters: ["default", ["html", { outputDir, singleFile: true }]],
		browser: {
			enabled: true,
			headless: true,
			provider: playwright({
				// Use the same Skia raster path on native and emulated Linux/amd64.
				launchOptions: { args: ["--disable-skia-runtime-opts"] },
				contextOptions: {
					...visualBrowserOptions,
					colorScheme: "dark",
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
