import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Toaster } from "@/components/ui/Toaster";
import type { SetOrigin } from "@/hooks/mutations/use-set-mutations";
import { toast } from "@/lib/toast";
import type { SetWithRelations, Units } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createTestQueryClient } from "@/test/query-client";
import { WorkoutSetRow } from "./WorkoutSetRow";

// The real mutation hook runs here: which callbacks outlive a newer save or an
// unmount is TanStack Query's behaviour, so only the network is stubbed.

const units: Units = {
	repetitionUnits: [{ id: "rep", name: "Reps" }],
	weightUnits: [{ id: "lb", name: "lbs" }],
};

const set = {
	id: "set-1",
	userId: "user-1",
	setGroupId: "group-1",
	exerciseId: "exercise-1",
	type: SetType.NORMAL,
	order: 0,
	reps: 8,
	repetitionUnitId: "rep",
	weight: 135,
	weightUnitId: "lb",
	restTime: 75,
	rpe: null,
	completed: false,
	exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
	repetitionUnit: units.repetitionUnits[0],
	weightUnit: units.weightUnits[0],
} as SetWithRelations;

/** Holds every PATCH open so a test decides when, and how, each save ends. */
const origin: SetOrigin = {
	owner: { type: "routineDay", id: "day-1" },
	setGroup: {
		id: "group-1",
		userId: "user-1",
		sessionId: null,
		routineDayId: "day-1",
		type: "NORMAL",
		order: 0,
		comment: null,
	},
	groupPosition: 0,
	position: 0,
};

function holdSaves() {
	const saves: PromiseWithResolvers<Response>[] = [];
	vi.stubGlobal("fetch", () => {
		const save = Promise.withResolvers<Response>();
		saves.push(save);
		return save.promise;
	});
	return {
		started: (count: number) =>
			vi.waitFor(() => expect(saves).toHaveLength(count)),
		fail: (index: number) =>
			saves[index].resolve(createJsonErrorResponse("Save failed")),
		// A saved set comes back inside its whole workout.
		succeed: (index: number) =>
			saves[index].resolve(
				createJsonSuccessResponse({
					id: "day-1",
					setGroups: [{ id: set.setGroupId, sets: [set] }],
				}),
			),
	};
}

async function renderRow() {
	const queryClient = createTestQueryClient();
	const tree = (mounted: boolean) => (
		<QueryClientProvider client={queryClient}>
			{mounted && (
				<WorkoutSetRow
					view={ListView.EditTemplate}
					set={set}
					setNum={1}
					units={units}
					origin={origin}
					startRestTimer={vi.fn()}
				/>
			)}
			<Toaster />
		</QueryClientProvider>
	);
	const screen = await render(tree(true));
	return {
		reps: screen.getByRole("textbox", { name: "Reps" }),
		weight: screen.getByRole("textbox", { name: "Weight" }),
		failure: screen.getByText("Failed to save set"),
		close: () => screen.rerender(tree(false)),
		/** Opens one of the row's popovers or menus and picks an option in it. */
		choose: async (
			trigger: string | RegExp,
			choiceRole: "button" | "menuitem",
			choice: string | RegExp,
		) => {
			await screen.getByRole("button", { name: trigger }).click();
			await screen.getByRole(choiceRole, { name: choice }).click();
		},
	};
}

describe("WorkoutSetRow failed saves", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("reports a failed reps save after the weight has saved again, and restores the reps", async () => {
		const saves = holdSaves();
		const row = await renderRow();

		await row.reps.fill("10");
		await userEvent.tab();
		await row.weight.fill("155");
		await userEvent.tab();
		await saves.started(2);
		saves.succeed(1);
		saves.fail(0);

		await expect.element(row.failure).toBeVisible();
		await expect.element(row.reps).toHaveValue("8");
		await expect.element(row.weight).toHaveValue("155");
	});

	it("reports a save that fails after the row has closed", async () => {
		const saves = holdSaves();
		const row = await renderRow();

		await row.reps.fill("10");
		await userEvent.tab();
		await saves.started(1);
		await row.close();
		await expect.element(row.reps).not.toBeInTheDocument();
		saves.fail(0);

		await expect.element(row.failure).toBeVisible();
	});

	it("restores the saved weight when its save fails", async () => {
		const saves = holdSaves();
		const row = await renderRow();

		await row.weight.fill("155");
		await userEvent.tab();
		await saves.started(1);
		saves.fail(0);

		await expect.element(row.weight).toHaveValue("135");
	});

	it("keeps a newer reps draft when an older reps save fails", async () => {
		const saves = holdSaves();
		const row = await renderRow();

		await row.reps.fill("10");
		await userEvent.tab();
		await saves.started(1);
		await row.reps.fill("12");
		saves.fail(0);

		await expect.element(row.failure).toBeVisible();
		await expect.element(row.reps).toHaveValue("12");
	});

	it.each<[string, string | RegExp, "button" | "menuitem", string | RegExp]>([
		["rest time", /^Rest time/, "button", "2:00"],
		["RPE", "Set RPE", "button", /4 RIR/],
		["rep unit", "Reps", "menuitem", "Reps"],
		["weight unit", "lbs", "menuitem", "lbs"],
	])(
		"reports a failed %s save after a later save",
		async (_, trigger, choiceRole, choice) => {
			const saves = holdSaves();
			const row = await renderRow();

			await row.choose(trigger, choiceRole, choice);
			await saves.started(1);
			await row.reps.fill("10");
			await userEvent.tab();
			await saves.started(2);
			saves.succeed(1);
			saves.fail(0);

			await expect.element(row.failure).toBeVisible();
		},
	);
});
