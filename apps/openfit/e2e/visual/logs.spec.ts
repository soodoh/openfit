import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import type { WorkoutSetMutationResult } from "@/lib/api-types";

const now = new Date("2026-04-08T12:00:00Z");

/** Each case registers its own user and removes it, with its workouts and lookups. */
async function withLogsFixture(
	page: Page,
	baseURL: string | undefined,
	theme: "light" | "dark",
	capture: () => Promise<void>,
): Promise<void> {
	const database = process.env.DATABASE_URL;
	if (!database?.startsWith("file:") || !database.endsWith("/visual.sqlite")) {
		throw new Error(
			"Use the disposable database in scripts/visual-test.sh app",
		);
	}
	const email = `visual-logs-${randomUUID()}@example.com`;
	const lookupIds: string[] = [];
	const post = async <T>(
		path: string,
		data: Record<string, unknown>,
	): Promise<T> => {
		const response = await page.request.post(path, { data });
		await expect(response).toBeOK();
		return response.json();
	};
	const lookup = async (type: string, name: string) => {
		const { id } = await post<{ id: string }>("/api/admin/lookups", {
			type,
			name,
		});
		lookupIds.push(id);
		return id;
	};
	const workout = (
		name: string,
		start: string,
		minutes: number,
		extra: Record<string, unknown> = {},
	) =>
		post<{ id: string }>("/api/sessions", {
			name,
			startTime: Date.parse(start),
			endTime: Date.parse(start) + minutes * 60_000,
			...extra,
		});
	try {
		await expect(
			await page.request.post("/api/auth/sign-up/email", {
				headers: { origin: baseURL ?? "" },
				data: { email, name: "Tempo", password: "visual-test-only-password" },
			}),
		).toBeOK();
		await expect(
			await page.request.patch("/api/user-profile", { data: { theme } }),
		).toBeOK();
		const categoryId = await lookup("categories", "Strength");
		const muscleId = await lookup("muscleGroups", "Chest");
		const reps = await lookup("repetitionUnits", "Reps");
		const lb = await lookup("weightUnits", "lbs");
		const bench = await post<{ id: string }>("/api/exercises", {
			name: "Barbell Bench Press",
			level: "beginner",
			categoryId,
			primaryMuscleIds: [muscleId],
		});

		await workout("Lower body", "2026-04-02T18:00:00Z", 68, { impression: 5 });
		await workout("Pull day", "2026-04-06T17:40:00Z", 44, { impression: 4 });
		const push = await workout("Push day", "2026-04-08T07:00:00Z", 46, {
			impression: 4,
			notes: "Bench felt steady. Keep the same first working set next time.",
		});
		await workout("Lunch mobility", "2026-04-08T12:15:00Z", 17);
		await workout("Lower body", "2026-04-08T17:10:00Z", 64, { impression: 5 });
		await workout("Recovery walk", "2026-04-08T19:30:00Z", 15, {
			impression: 3,
			notes: "Easy pace after lower body. Calves felt tight.",
		});
		await workout("Push day", "2026-03-31T17:20:00Z", 47, { impression: 5 });
		const group = await post<{ sets: WorkoutSetMutationResult[] }>(
			"/api/set-groups",
			{ sessionId: push.id, exerciseId: bench.id, numSets: 2 },
		);
		for (const [index, set] of group.sets.entries()) {
			await expect(
				await page.request.patch(`/api/sets/${set.id}`, {
					data: {
						completed: true,
						reps: 8 - index * 2,
						weight: 135 + index * 10,
						repetitionUnitId: reps,
						weightUnitId: lb,
					},
				}),
			).toBeOK();
		}

		await page.clock.setFixedTime(now);
		await page.addInitScript(
			(preference) => localStorage.setItem("theme", preference),
			theme,
		);
		await page.goto("/logs");
		await expect(
			page
				.getByRole("region", { name: "Wednesday, April 8" })
				.getByText("4 workouts"),
		).toBeVisible();
		await expect(page.locator("html")).toHaveClass(
			new RegExp(`\\b${theme}\\b`),
		);
		await page.evaluate(async () => {
			const logo = new Image();
			logo.src = "/logo.svg";
			await logo.decode();
			await document.fonts.ready;
		});
		await capture();
	} finally {
		execFileSync("bun", [
			"-e",
			`
			import { Database } from "bun:sqlite";
			const database = new Database(process.argv[1], { create: false });
			database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
			database.run("DELETE FROM users WHERE email = ?", [process.argv[2]]);
			for (const table of ["categories", "muscle_groups", "repetition_units", "weight_units"]) {
				for (const id of process.argv.slice(3)) database.run("DELETE FROM " + table + " WHERE id = ?", [id]);
			}
			database.close();
		`,
			database.slice(5),
			email,
			...lookupIds,
		]);
	}
}

test("busy day on a phone in light", async ({ page, baseURL }, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The busy day is a narrow-layout reference.",
	);
	await withLogsFixture(page, baseURL, "light", async () => {
		await expect(
			page.getByRole("button", { name: "Wednesday, April 8, 4 workouts" }),
		).toHaveAttribute("aria-pressed", "true");
		// Scroll as a phone user would, so the fixed tabs sit below the last workout.
		await page.evaluate(() =>
			window.scrollTo(0, document.documentElement.scrollHeight),
		);
		await expect(
			page.getByRole("button", { name: /^Recovery walk/ }),
		).toBeInViewport();
		await expect(page).toHaveScreenshot("logs-busy-day-light.png");
	});
});

test("workout detail and edit on desktop in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"Detail and edit are desktop dialog references.",
	);
	await withLogsFixture(page, baseURL, "dark", async () => {
		await page
			.getByRole("region", { name: "Wednesday, April 8" })
			.getByRole("button", { name: /^Push day/ })
			.click();
		const detail = page.getByRole("dialog", { name: "Push day" });
		await expect(detail.getByText("Barbell Bench Press")).toBeVisible();
		await expect(page).toHaveScreenshot("logs-detail-dark.png");

		await detail.getByRole("button", { name: "Edit workout" }).click();
		const form = page.getByRole("dialog", { name: "Edit workout" });
		await expect(
			form.getByRole("textbox", { name: "Workout name" }),
		).toBeFocused();
		await expect(page).toHaveScreenshot("logs-edit-dark.png");
	});
});
