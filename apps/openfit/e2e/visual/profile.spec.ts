import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";

/** Each case registers its own user and removes it, with its gyms and lookups. */
async function withProfileFixture(
	page: Page,
	baseURL: string | undefined,
	theme: "light" | "dark",
	capture: (profile: Locator) => Promise<void>,
): Promise<void> {
	const database = process.env.DATABASE_URL;
	if (!database?.startsWith("file:") || !database.endsWith("/visual.sqlite")) {
		throw new Error(
			"Use the disposable database in scripts/visual-test.sh app",
		);
	}
	const email = `visual-profile-${randomUUID()}@example.com`;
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
	try {
		await expect(
			await page.request.post("/api/auth/sign-up/email", {
				headers: { origin: baseURL ?? "" },
				data: { email, name: "Tempo", password: "visual-test-only-password" },
			}),
		).toBeOK();
		const reps = await lookup("repetitionUnits", "Repetitions");
		await lookup("repetitionUnits", "Seconds");
		const lb = await lookup("weightUnits", "lb");
		await lookup("weightUnits", "kg");
		const equipment = [];
		for (const name of [
			"Barbell",
			"Bench",
			"Cable machine",
			"Dumbbells",
			"Squat rack",
		]) {
			equipment.push(await lookup("equipment", name));
		}
		const downtown = await post<{ id: string }>("/api/gyms", {
			name: "Downtown Strength",
			equipmentIds: equipment,
		});
		await post("/api/gyms", {
			name: "Home gym",
			equipmentIds: [equipment[3]],
		});
		await expect(
			await page.request.patch("/api/user-profile", {
				data: {
					theme,
					defaultGymId: downtown.id,
					defaultRepetitionUnitId: reps,
					defaultWeightUnitId: lb,
				},
			}),
		).toBeOK();

		await page.clock.setFixedTime(new Date("2026-04-08T12:00:00Z"));
		await page.addInitScript(
			(preference) => localStorage.setItem("theme", preference),
			theme,
		);
		await page.goto("/exercises");
		await expect(page.locator("html")).toHaveClass(
			new RegExp(`\\b${theme}\\b`),
		);
		await page.getByRole("button", { name: "Account", exact: true }).click();
		await page.getByRole("menuitem", { name: "Profile", exact: true }).click();
		const profile = page.getByRole("dialog", { name: "Profile", exact: true });
		await expect(
			profile.getByRole("combobox", { name: "Default weight unit" }),
		).toHaveText("lb");
		await page.evaluate(async () => {
			const logo = new Image();
			logo.src = "/logo.svg";
			await logo.decode();
			await document.fonts.ready;
		});
		await capture(profile);
	} finally {
		execFileSync("bun", [
			"-e",
			`
			import { Database } from "bun:sqlite";
			const database = new Database(process.argv[1], { create: false });
			database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
			database.run("DELETE FROM users WHERE email = ?", [process.argv[2]]);
			for (const table of ["equipment", "repetition_units", "weight_units"]) {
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

test("Profile sheet with a Settings draft on a phone in light", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The Profile sheet is a narrow-layout reference.",
	);
	await withProfileFixture(page, baseURL, "light", async (profile) => {
		await profile.getByRole("radio", { name: "Dark" }).check();
		await expect(
			profile.getByRole("tab", { name: "Settings, unsaved changes" }),
		).toBeVisible();
		// Appearance waits for Save, so the draft is captured in the saved palette.
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await expect(page).toHaveScreenshot("profile-settings-draft-light.png");
	});
});

test("Profile sections on desktop in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"The section rail is a desktop dialog reference.",
	);
	await withProfileFixture(page, baseURL, "dark", async (profile) => {
		await profile.getByRole("tab", { name: "Equipment" }).click();
		await expect(
			profile.getByRole("list", { name: "Gyms" }).getByRole("listitem"),
		).toHaveCount(2);
		await expect(page).toHaveScreenshot("profile-equipment-dark.png");

		await profile.getByRole("tab", { name: "Data" }).click();
		await expect(
			profile.getByRole("region", { name: "Import data" }),
		).toBeVisible();
		await expect(page).toHaveScreenshot("profile-data-dark.png");
	});
});
