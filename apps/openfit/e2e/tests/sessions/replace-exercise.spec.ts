import { expect, test } from "@/e2e/fixtures/base.fixture";
import { send } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { WorkoutSession } from "@/lib/types";

type Named = { id: string; name: string };

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "replace");
});

test("resets the weights of unlogged sets when the new exercise has another load type", async ({
	page,
}) => {
	const lookup = (kind: string) =>
		send<Named[]>(page, "get", `/api/lookups/${kind}`);
	const [category] = await lookup("categories");
	const [muscle] = await lookup("muscle-groups");
	const createExercise = (name: string, loadType: string) =>
		send<Named>(page, "post", "/api/exercises", {
			name,
			loadType,
			level: "beginner",
			categoryId: category?.id,
			primaryMuscleIds: [muscle?.id],
		});
	const lifted = await createExercise("Lifted dip", "external");
	await createExercise("Assisted dip", "assisted");

	const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
		name: "Swap day",
	});
	const { setGroups } = await send<WorkoutSession>(
		page,
		"post",
		"/api/set-groups",
		{ sessionId: session.id, exerciseId: lifted.id, numSets: 2 },
	);
	const [logged, open] = setGroups[0]?.sets ?? [];
	await send(page, "patch", `/api/sets/${logged?.id}`, {
		completed: true,
		weight: 60,
	});
	await send(page, "patch", `/api/sets/${open?.id}`, { weight: 60 });

	await page.goto("/workout");
	const weight = (set: number, label: "Weight" | "Assistance" = "Weight") =>
		page
			.getByRole("group", { name: `set ${set} for` })
			.getByRole("textbox", { name: new RegExp(`^${label}`) });
	// Typed but not logged, so only the screen holds it.
	await weight(2).fill("65");

	await page.getByRole("button", { name: "Tools for Lifted dip" }).click();
	await page
		.getByRole("menuitem", { name: "Replace with similar exercise" })
		.click();
	const sheet = page.getByRole("dialog", { name: "Replace Exercise" });
	await sheet
		.getByRole("textbox", { name: "Search exercises" })
		.fill("Assisted dip");
	await sheet.getByRole("button", { name: /Assisted dip/ }).click();
	await sheet.getByRole("button", { name: "Replace", exact: true }).click();
	await expect(sheet).toBeHidden();

	await expect(weight(1, "Assistance")).toHaveValue("60");
	await expect(weight(2, "Assistance")).toHaveValue("0");
});
