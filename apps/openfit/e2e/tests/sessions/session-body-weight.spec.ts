import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@/e2e/fixtures/base.fixture";
import { send, withRoutine } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { follow } from "@/e2e/utils/journey.helper";
import type { UserProfileWithDefaults, WorkoutSession } from "@/lib/types";

const input = (form: Locator) =>
	form.getByRole("textbox", { name: "Body weight" });
const unit = (form: Locator) =>
	form.getByRole("combobox", { name: "Body weight unit" });

/** Opens the active workout's Edit Session form from the workout page. */
async function editActiveWorkout(page: Page): Promise<Locator> {
	await page.getByRole("button", { name: /^Edit actions for workout/ }).click();
	await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
	return page.getByRole("dialog", { name: "Edit Session" });
}

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "body-weight", "Body Weight Tester");
	await send(page, "patch", "/api/user-profile", {
		bodyWeight: 80.5,
		bodyWeightUnit: "kg",
	});
});

test("starts with a copy of the profile's body weight, then keeps its own", async ({
	page,
	dashboardPage,
	logsPage,
}) => {
	await dashboardPage.goto();
	await dashboardPage.clickNewWorkout();
	const create = page.getByRole("dialog", { name: "New Session" });
	await expect(input(create)).toHaveValue("80.5");
	await expect(unit(create)).toHaveText("kg");
	await create.getByLabel("Session Name").fill("Pull day");
	await create.getByRole("button", { name: "Create Session" }).click();
	await expect(page).toHaveURL("/workout");

	// Clear it on the workout only.
	const edit = await editActiveWorkout(page);
	await expect(input(edit)).toHaveValue("80.5");
	await input(edit).clear();
	await edit.getByRole("button", { name: "Save Changes" }).click();
	await expect(edit).toBeHidden();

	// A new profile body weight fills the open workout, without a reload.
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await page.getByRole("menuitem", { name: "Profile", exact: true }).click();
	const profile = page.getByRole("dialog", { name: "Profile", exact: true });
	await expect(input(profile)).toHaveValue("80.5");
	await input(profile).fill("82");
	const refreshed = page.waitForResponse(
		(response) =>
			/\/api\/sessions\/[^/]+$/.test(new URL(response.url()).pathname) &&
			response.request().method() === "GET",
	);
	await profile.getByRole("button", { name: "Save settings" }).click();
	await expect(profile).toBeHidden();
	await refreshed;
	await editActiveWorkout(page);
	await expect(input(edit)).toHaveValue("82");
	await edit.getByRole("button", { name: "Cancel" }).click();

	const active = await send<WorkoutSession>(
		page,
		"get",
		"/api/sessions/current",
	);
	await send(page, "post", `/api/sessions/${active.id}/finish`, {
		endTime: Date.now() + 60_000,
		notes: "",
	});

	// Edit it on the finished workout, where the profile no longer reaches it.
	await send(page, "patch", "/api/user-profile", {
		bodyWeight: 90,
		bodyWeightUnit: "kg",
	});
	await logsPage.goto();
	await logsPage.listButton.click();
	await logsPage.listCard("Pull day").click();
	const detail = logsPage.dialog("Pull day");
	await expect(detail.getByText("82 kg", { exact: true })).toBeVisible();
	await detail.getByRole("button", { name: "Edit workout" }).click();
	const form = logsPage.dialog("Edit workout");
	await input(form).fill("0");
	await form.getByRole("button", { name: "Save workout" }).click();
	await expect(input(form)).toHaveAccessibleDescription(
		/Enter a body weight above 0/,
	);
	await input(form).fill("179,5");
	await unit(form).click();
	await page.getByRole("option", { name: "lb", exact: true }).click();
	await form.getByRole("button", { name: "Save workout" }).click();
	await expect(detail.getByText("179.5 lb", { exact: true })).toBeVisible();

	await page.reload();
	await logsPage.listButton.click();
	await logsPage.listCard("Pull day").click();
	await expect(detail.getByText("179.5 lb", { exact: true })).toBeVisible();
	await expect(
		send<UserProfileWithDefaults>(page, "get", "/api/user-profile"),
	).resolves.toMatchObject({ bodyWeight: 90, bodyWeightUnit: "kg" });
});

test("copies the profile's body weight when a routine day is started", async ({
	page,
	dashboardPage,
}) => {
	await withRoutine(page, "Strength", async (routine) => {
		await send(page, "post", "/api/routine-days", {
			routineId: routine.id,
			description: "Leg day",
			weekdays: [],
		});
		await dashboardPage.goto();
		await follow(page, "Routines");
		await page.getByRole("button", { name: "Start Leg day" }).click();
		await expect(page).toHaveURL("/workout");

		const edit = await editActiveWorkout(page);
		await expect(input(edit)).toHaveValue("80.5");
		await expect(unit(edit)).toHaveText("kg");
	});
});
