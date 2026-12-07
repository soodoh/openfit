import { expect, test } from "@playwright/test";
import { textContrast } from "@/e2e/utils/contrast";
import {
	preferTheme,
	settle,
	withVisualUser,
} from "@/e2e/visual/visual-fixture";

for (const theme of ["light", "dark"] as const) {
	test(`signed-in shell with an unfinished workout in ${theme}`, async ({
		page,
		baseURL,
	}) => {
		await withVisualUser(
			page,
			baseURL,
			{ prefix: "shell", theme },
			async () => {
				await expect(
					await page.request.post("/api/sessions", {
						data: {
							name: "Tempo Workout",
							startTime: Date.parse("2026-04-08T11:30:00Z"),
						},
					}),
				).toBeOK();

				await page.clock.setFixedTime(new Date("2026-04-08T12:00:00Z"));
				await preferTheme(page, theme);
				await page.goto("/exercises");
				await expect(
					page.getByRole("heading", { name: "No exercises available" }),
				).toBeVisible();
				const resume = page.getByRole("link", { name: "Resume workout" });
				const nav = page.getByRole("navigation", { name: "Primary" });
				await expect(resume).toBeInViewport();
				await expect(
					nav.getByRole("link", { name: "Exercises" }),
				).toHaveAttribute("aria-current", "page");
				await settle(page, theme);
				for (const link of [...(await nav.getByRole("link").all()), resume]) {
					expect(await textContrast(link)).toBeGreaterThanOrEqual(4.5);
				}
				await expect(page).toHaveScreenshot(`shell-resume-${theme}.png`);
			},
		);
	});
}
