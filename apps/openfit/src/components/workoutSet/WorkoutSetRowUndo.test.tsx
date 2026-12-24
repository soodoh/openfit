import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Toaster } from "@/components/ui/Toaster";
import { useBulkEditSetGroup, useUpdateSetGroup } from "@/hooks";
import { queryKeys } from "@/lib/query-keys";
import { toast } from "@/lib/toast";
import type { Units, WorkoutSet } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createWorkoutSession, createWorkoutSetGroup } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { WorkoutSetRow } from "./WorkoutSetRow";

// The real mutation hooks and workout cache run here, over a small stand-in for
// the server. The row keeps the set it was rendered with, like a list that hasn't
// refreshed.

const units: Units = {
	repetitionUnits: [{ id: "rep", name: "Reps" }],
	weightUnits: [{ id: "lb", name: "lbs" }],
};
const LOADED_AT = "2026-04-12T10:00:00.000Z";
const SAVED_AT = "2026-04-12T10:00:05.000Z";
const setGroup = createWorkoutSetGroup({
	id: "group-1",
	updatedAt: new Date(LOADED_AT),
	sets: [
		{
			id: "set-1",
			updatedAt: new Date(LOADED_AT),
			repetitionUnit: { id: "rep", name: "Reps" },
			weightUnit: { id: "lb", name: "lbs" },
		},
	],
});
const [set] = setGroup.sets;

/** Saves edits as the server would, and records what Undo sends. */
function stubServer() {
	const stored = structuredClone(setGroup);
	let deleted = false;
	const server = {
		/** Decides what happens to each set edit; by default it is saved. */
		onSetEdit: (_edit: object): Promise<unknown> | "fail" | undefined =>
			undefined,
		restored: vi.fn(),
	};
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		const body = init?.body ? JSON.parse(String(init.body)) : {};
		if (url === "/api/sets/restore") {
			server.restored(body);
			deleted = false;
		} else if (init?.method === "DELETE") {
			deleted = true;
		} else if (init) {
			if (url === "/api/sets/set-1") {
				const outcome = server.onSetEdit(body);
				if (outcome === "fail") return createJsonErrorResponse("Save failed");
				await outcome;
			}
			const target =
				url === "/api/set-groups/group-1" ? stored : stored.sets[0];
			Object.assign(target, body, { updatedAt: SAVED_AT });
		}
		return createJsonSuccessResponse(
			structuredClone({
				...createWorkoutSession(),
				setGroups: deleted ? [] : [stored],
			}),
		);
	});
	return server;
}

function GroupTools() {
	const bulkEdit = useBulkEditSetGroup();
	const updateGroup = useUpdateSetGroup();
	return (
		<>
			<button
				type="button"
				onClick={() => bulkEdit.mutate({ id: "group-1", rpe: 9 })}
			>
				Bulk edit {bulkEdit.status}
			</button>
			<button
				type="button"
				onClick={() => updateGroup.mutate({ id: "group-1", comment: "Slow" })}
			>
				Comment {updateGroup.status}
			</button>
		</>
	);
}

async function renderRow(view: ListView, shown: WorkoutSet = set) {
	const queryClient = createTestQueryClient({
		defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
	});
	const cache = (current: WorkoutSet) =>
		queryClient.setQueryData(queryKeys.sessions.detail("session-1"), {
			...createWorkoutSession(),
			setGroups: [{ ...setGroup, sets: [current] }],
		});
	cache(shown);
	const tree = (current: WorkoutSet) => (
		<QueryClientProvider client={queryClient}>
			<WorkoutSetRow
				view={view}
				set={current}
				setNum={1}
				units={units}
				origin={{
					owner: { type: "session", id: "session-1" },
					setGroup,
					groupPosition: 0,
					position: 0,
				}}
				startRestTimer={vi.fn()}
			/>
			<GroupTools />
			<Toaster />
		</QueryClientProvider>
	);
	const screen = await render(tree(shown));
	return {
		refresh: (next: WorkoutSet) => {
			cache(next);
			return screen.rerender(tree(next));
		},
	};
}

const button = (name: string | RegExp) =>
	page.getByRole("button", { name, exact: true });

async function deleteAndUndo() {
	await button("Delete set").click();
	await button("Undo").click();
}

describe("WorkoutSetRow Undo before the list has refreshed", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("restores a changed type, reps and weight", async () => {
		const server = stubServer();
		await renderRow(ListView.EditTemplate);
		await button("1").click();
		await page.getByRole("menuitem", { name: "Warmup" }).click();
		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
		await page.getByRole("textbox", { name: "Reps" }).fill("10");
		await page.getByRole("textbox", { name: "Weight" }).fill("155.5");

		await deleteAndUndo();

		await vi.waitFor(() =>
			expect(server.restored).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					set: expect.objectContaining({
						id: "set-1",
						type: SetType.WARMUP,
						reps: 10,
						weight: 155.5,
					}),
				}),
			),
		);
	});

	it("restores a rest time saved in an active workout", async () => {
		const server = stubServer();
		await renderRow(ListView.CurrentSession);
		await button(/^Details for set 1/).click();
		await page.getByRole("textbox", { name: "Rest time" }).fill("2:00");
		await button("Save rest").click();
		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
		await button(/^Details for set 1/).click();

		await deleteAndUndo();

		await vi.waitFor(() =>
			expect(server.restored).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					set: expect.objectContaining({ restTime: 120 }),
				}),
			),
		);
	});

	it("restores an edit that is still being saved", async () => {
		const server = stubServer();
		const save = Promise.withResolvers<void>();
		server.onSetEdit = () => save.promise;
		await renderRow(ListView.EditTemplate);
		await page.getByRole("textbox", { name: "Reps" }).fill("10");

		await deleteAndUndo();
		save.resolve();

		await vi.waitFor(() =>
			expect(server.restored).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ set: expect.objectContaining({ reps: 10 }) }),
			),
		);
	});

	it("offers Undo before the workout has been refetched", async () => {
		const server = stubServer();
		server.onSetEdit = () => new Promise(() => {});
		const answer = fetch;
		vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
			init ? answer(url, init) : new Promise(() => {}),
		);
		await renderRow(ListView.EditTemplate);
		await page.getByRole("textbox", { name: "Reps" }).fill("10");

		await button("Delete set").click();

		await expect.element(button("Undo")).toBeVisible();
		await expect
			.element(button("Delete set"))
			.toHaveAttribute("aria-disabled", "true");
	});

	it("leaves out an edit that failed, but keeps one that was saved", async () => {
		const server = stubServer();
		server.onSetEdit = (edit) => ("weight" in edit ? "fail" : undefined);
		await renderRow(ListView.EditTemplate);
		await page.getByRole("textbox", { name: "Reps" }).fill("10");
		await page.getByRole("textbox", { name: "Weight" }).fill("155.5");
		await userEvent.tab();
		await expect
			.element(
				page
					.getByRole("region", { name: "Notifications" })
					.getByText("Failed to save set"),
			)
			.toBeVisible();

		await deleteAndUndo();

		await vi.waitFor(() =>
			expect(server.restored).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					set: expect.objectContaining({ reps: 10, weight: 135 }),
				}),
			),
		);
	});

	it("restores a bulk edit and the group's comment", async () => {
		const server = stubServer();
		await renderRow(ListView.EditTemplate);
		await button("Bulk edit idle").click();
		await expect.element(button("Bulk edit success")).toBeVisible();
		await button("Comment idle").click();
		await expect.element(button("Comment success")).toBeVisible();

		await deleteAndUndo();

		await vi.waitFor(() =>
			expect(server.restored).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					setGroup: {
						id: "group-1",
						type: "NORMAL",
						comment: "Slow",
						position: 0,
					},
					set: expect.objectContaining({ rpe: 9 }),
				}),
			),
		);
	});

	it("restores what the list shows once it is newer than the last save", async () => {
		const server = stubServer();
		const { refresh } = await renderRow(ListView.EditTemplate);
		await page.getByRole("textbox", { name: "Reps" }).fill("10");
		await userEvent.tab();
		// Changed again since, for example on another device.
		await refresh({ ...set, reps: 12, updatedAt: "2026-04-12T10:01:00.000Z" });
		await expect
			.element(page.getByRole("textbox", { name: "Reps" }))
			.toHaveValue("12");

		await deleteAndUndo();

		await vi.waitFor(() =>
			expect(server.restored).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ set: expect.objectContaining({ reps: 12 }) }),
			),
		);
	});
});
