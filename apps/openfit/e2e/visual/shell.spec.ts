import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { textContrast } from "@/e2e/utils/contrast";

for (const theme of ["light", "dark"] as const) {
	test(`signed-in shell with an unfinished workout in ${theme}`, async ({
		page,
		baseURL,
	}) => {
		const email = `visual-shell-${randomUUID()}@example.com`;
		const database = process.env.DATABASE_URL;
		if (
			!database?.startsWith("file:") ||
			!database.endsWith("/visual.sqlite")
		) {
			throw new Error(
				"Use the disposable database in scripts/visual-test.sh app",
			);
		}
		try {
			const registration = await page.request.post("/api/auth/sign-up/email", {
				headers: { origin: baseURL ?? "" },
				data: { email, name: "Tempo", password: "visual-test-only-password" },
			});
			await expect(registration).toBeOK();
			await expect(
				await page.request.patch("/api/user-profile", { data: { theme } }),
			).toBeOK();
			await expect(
				await page.request.post("/api/sessions", {
					data: {
						name: "Tempo Workout",
						startTime: Date.parse("2026-04-08T11:30:00Z"),
					},
				}),
			).toBeOK();

			await page.clock.setFixedTime(new Date("2026-04-08T12:00:00Z"));
			await page.addInitScript(
				(preference) => localStorage.setItem("theme", preference),
				theme,
			);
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
			await expect(page.locator("html")).toHaveClass(
				new RegExp(`\\b${theme}\\b`),
			);
			await page.evaluate(async () => {
				const logo = new Image();
				logo.src = "/logo.svg";
				await logo.decode();
				await document.fonts.ready;
			});
			for (const link of [...(await nav.getByRole("link").all()), resume]) {
				expect(await textContrast(link)).toBeGreaterThanOrEqual(4.5);
			}
			await expect(page).toHaveScreenshot(`shell-resume-${theme}.png`);
		} finally {
			// Cascade only the fixture user; the separate guest capture requires bootstrap.
			execFileSync("bun", [
				"-e",
				`
				import { Database } from "bun:sqlite";
				const database = new Database(process.argv[1], { create: false });
				database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
				database.run("DELETE FROM users WHERE email = ?", [process.argv[2]]);
				database.close();
			`,
				database.slice(5),
				email,
			]);
		}
	});
}
