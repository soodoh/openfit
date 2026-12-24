import {
	defaultScheduler,
	notifyManager,
	QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Toaster } from "@/components/ui/Toaster";
import { useSession } from "@/hooks/queries/use-sessions";
import { queryKeys } from "@/lib/query-keys";
import { toast } from "@/lib/toast";
import type { Units, WorkoutSession } from "@/lib/types";
import { ListView } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createWorkoutSession } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { WorkoutList } from "./WorkoutList";

// The real mutation hooks, workout cache and session query run here, over a small
// stand-in for the server.

const units: Units = {
	repetitionUnits: [{ id: "reps", name: "Reps" }],
	weightUnits: [{ id: "lb", name: "lbs" }],
};

const saved = createWorkoutSession({
	setGroups: [
		{
			id: "bench",
			sets: [
				{ id: "set-1", order: 0, reps: 5 },
				{ id: "set-2", order: 1, reps: 8 },
			],
		},
		{
			id: "squat",
			sets: [
				{
					id: "set-3",
					exerciseId: "exercise-2",
					exercise: { name: "Squat" },
					reps: 3,
				},
			],
		},
	],
});

const savedInOrder = <Item extends { id: string }>(
	items: Item[],
	ids: string[],
): Item[] =>
	ids.flatMap((id, order) =>
		items.filter((item) => item.id === id).map((item) => ({ ...item, order })),
	);

/** One superset group that alternates between two exercises. */
const superset = createWorkoutSession({
	setGroups: [
		{
			id: "superset",
			type: "SUPERSET",
			sets: [
				{ id: "set-1", order: 0 },
				{
					id: "set-2",
					order: 1,
					exerciseId: "exercise-2",
					exercise: { name: "Squat" },
				},
			],
		},
	],
});

/** Saves reorders as the server would, and records the other requests for the session. */
function stubServer(workout = saved) {
	let stored: WorkoutSession = structuredClone(workout);
	const server = {
		/** Decides what happens to a reorder; by default it is saved. */
		onReorder: (): Promise<unknown> | "fail" | undefined => undefined,
		refetches: vi.fn(),
	};
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		if (!init) {
			if (url !== "/api/sessions/session-1") {
				// The lookups and "Previous" that the list also loads.
				return createJsonSuccessResponse([]);
			}
			server.refetches();
			return createJsonSuccessResponse(stored);
		}
		const outcome = server.onReorder();
		if (outcome === "fail") return createJsonErrorResponse("Reorder failed");
		await outcome;
		const body = JSON.parse(String(init.body));
		stored = {
			...stored,
			setGroups: body.setGroupIds
				? savedInOrder(stored.setGroups, body.setGroupIds)
				: stored.setGroups.map((group) =>
						group.id === body.setGroupId
							? { ...group, sets: savedInOrder(group.sets, body.setIds) }
							: group,
					),
		};
		return createJsonSuccessResponse(stored);
	});
	return server;
}

function Session({ finished }: { finished: boolean }) {
	const { data } = useSession("session-1");
	if (!data) return null;
	const workout = {
		sessionOrDayId: data.id,
		setGroups: data.setGroups,
		units,
	};
	return finished ? (
		<WorkoutList view={ListView.ViewSession} {...workout} />
	) : (
		<WorkoutList view={ListView.CurrentSession} {...workout} />
	);
}

async function renderWorkout({
	finished,
	workout: initial = saved,
}: {
	finished: boolean;
	workout?: WorkoutSession;
}) {
	const queryClient = createTestQueryClient({
		defaultOptions: {
			queries: {
				gcTime: Number.POSITIVE_INFINITY,
				staleTime: Number.POSITIVE_INFINITY,
			},
		},
	});
	const cache = (workout: WorkoutSession) =>
		queryClient.setQueryData(queryKeys.sessions.detail("session-1"), workout);
	cache(initial);
	await render(
		<QueryClientProvider client={queryClient}>
			<Session finished={finished} />
			<Toaster />
		</QueryClientProvider>,
	);
	return { cache };
}

const startReordering = () =>
	page.getByRole("switch", { name: "Reorder exercises" }).click();

/** An active workout that is ready to reorder. */
async function renderSession() {
	const workout = await renderWorkout({ finished: false });
	await startReordering();
	return workout;
}

const exercises = () =>
	[...document.querySelectorAll('[role="article"]')].map((article) =>
		article.getAttribute("aria-label"),
	);

const benchReps = () =>
	[
		...document.querySelectorAll<HTMLInputElement>(
			'[aria-label="Bench Press"] input[id$="-reps"]',
		),
	].map((input) => input.value);

/** Every different order `read` sees from now on, one for each change to the page. */
function record(read: () => unknown) {
	const seen = [read()];
	const observer = new MutationObserver(() => {
		const next = read();
		if (JSON.stringify(next) !== JSON.stringify(seen.at(-1))) seen.push(next);
	});
	observer.observe(document.body, {
		subtree: true,
		childList: true,
		attributes: true,
		characterData: true,
	});
	return { seen, stop: () => observer.disconnect() };
}

const button = (name: string) =>
	page.getByRole("button", { name, exact: true });

const notification = (title: string) =>
	page.getByRole("region", { name: "Notifications" }).getByText(title);

const reorders = [
	{
		what: "sets",
		move: "Move set 1 for Bench Press down",
		read: benchReps,
		before: ["5", "8"],
		after: ["8", "5"],
		moved: "Set moved to position 2 of 2 in Bench Press.",
		failure: "Failed to reorder sets",
	},
	{
		what: "set groups",
		move: "Move Bench Press down",
		read: exercises,
		before: ["Bench Press", "Squat"],
		after: ["Squat", "Bench Press"],
		moved: "Bench Press moved to position 2 of 2.",
		failure: "Failed to reorder exercises",
	},
];

/** A reorder waits to be released, or refused, before the server answers it. */
function holdReorder(server: ReturnType<typeof stubServer>) {
	const answer = Promise.withResolvers<void>();
	server.onReorder = () => answer.promise;
	return {
		release: () => answer.resolve(),
		refuse: () => answer.reject(new Error("Refused")),
	};
}

const deleteSet = () => page.getByRole("button", { name: "Delete set" });

/** Opens the dialog that holds a set's Delete set. */
const openSetDetails = () => button("Details for set 1 for Squat").click();

describe.each(reorders)(
	"reordering $what",
	({ move, read, before, after, moved, failure }) => {
		beforeEach(() => {
			toast.clear();
		});

		afterEach(() => {
			notifyManager.setScheduler(defaultScheduler);
			vi.unstubAllGlobals();
		});

		it("never shows the old order again, and doesn't refetch", async () => {
			const server = stubServer();
			const { release } = holdReorder(server);
			await renderSession();
			// Components hear of a cache write late, well after React could have
			// dropped the optimistic order.
			notifyManager.setScheduler((notify) => setTimeout(notify, 50));
			const order = record(read);

			await button(move).click();
			await vi.waitFor(() => expect(read()).toEqual(after));
			release();
			await expect.element(page.getByText(moved)).toBeInTheDocument();
			// Keep watching until the late notification has been and gone.
			await new Promise((resolve) => setTimeout(resolve, 200));
			order.stop();

			expect(order.seen).toEqual([before, after]);
			expect(server.refetches).not.toHaveBeenCalled();
		});

		it("returns to the saved order and says why when it fails", async () => {
			const server = stubServer();
			server.onReorder = () => "fail";
			await renderSession();

			await button(move).click();

			await expect.element(notification(failure)).toBeVisible();
			await expect.element(notification("Reorder failed")).toBeVisible();
			await vi.waitFor(() => expect(read()).toEqual(before));
		});

		it.each(["saved", "refused"])(
			"disables Delete set until the reorder is %s",
			async (result) => {
				const server = stubServer();
				const { release, refuse } = holdReorder(server);
				await renderSession();

				await button(move).click();
				await openSetDetails();
				await expect
					.element(deleteSet())
					.toHaveAttribute("aria-disabled", "true");
				if (result === "saved") release();
				else refuse();

				await expect
					.element(deleteSet())
					.toHaveAttribute("aria-disabled", "false");
				await vi.waitFor(() =>
					expect(read()).toEqual(result === "saved" ? after : before),
				);
			},
		);

		it("shows other changes to the workout while it is saving", async () => {
			const server = stubServer();
			const { release } = holdReorder(server);
			const { cache } = await renderSession();
			await button(move).click();
			await vi.waitFor(() => expect(read()).toEqual(after));

			const [bench, squat] = saved.setGroups;
			cache({
				...saved,
				setGroups: [
					{
						...bench,
						sets: bench.sets.map((set) => ({ ...set, completed: true })),
					},
					squat,
				],
			});

			await expect.element(page.getByText("2/2 logged")).toBeVisible();
			expect(read()).toEqual(after);
			// React holds every later optimistic update until this one has ended.
			release();
			await expect.element(page.getByText(moved)).toBeInTheDocument();
		});
	},
);

const benchGroup = () => page.getByRole("button", { name: /^Bench Press/ });

/** Picks an item up, moves it down onto the next one and drops it, all by keyboard. */
async function dragDownByKeyboard(handle: Locator, next: string) {
	handle.element().focus();
	await userEvent.keyboard("{Enter}");
	await expect.element(handle).toHaveAttribute("aria-pressed", "true");
	await vi.waitFor(async () => {
		await userEvent.keyboard("{ArrowDown}");
		expect(document.body.textContent).toContain(`over droppable area ${next}`);
	});
	await userEvent.keyboard("{Enter}");
}

describe("set drag handles in an active workout", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([
		{
			what: "set and exercise",
			workout: saved,
			handles: [
				"Drag to reorder set 1 for Bench Press",
				"Drag to reorder set 2 for Bench Press",
				"Drag to reorder set 1 for Squat",
			],
		},
		{
			what: "superset round and exercise",
			workout: superset,
			handles: [
				"Drag to reorder Round 1 · Bench Press",
				"Drag to reorder Round 1 · Squat",
			],
		},
	])("are each named by their $what", async ({ workout, handles }) => {
		stubServer(workout);
		await renderWorkout({ finished: false, workout });
		await startReordering();

		for (const handle of handles) {
			await expect.element(button(handle)).toBeInTheDocument();
		}
	});
});

describe("reordering a finished session", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([
		{
			what: "a set",
			prepare: () => benchGroup().click(),
			handle: "Drag to reorder set 1 in Bench Press",
			next: "set-2",
			moved: "Set moved to position 2 of 2 in Bench Press.",
		},
		{
			what: "an exercise",
			prepare: startReordering,
			handle: "Drag to reorder Bench Press",
			next: "squat",
			moved: "Bench Press moved to position 2 of 2.",
		},
	])("announces where $what went", async ({ prepare, handle, next, moved }) => {
		stubServer();
		await renderWorkout({ finished: true });
		await prepare();

		await dragDownByKeyboard(button(handle), next);

		await expect
			.element(page.getByRole("status").filter({ hasText: "moved" }))
			.toHaveTextContent(moved);
	});

	it("names each superset set by its own exercise and current position", async () => {
		stubServer(superset);
		await renderWorkout({ finished: true, workout: superset });
		await page.getByRole("button", { name: /^Bench Press \+ Squat/ }).click();
		await expect
			.element(button("Drag to reorder set 2 in Squat"))
			.toBeInTheDocument();

		await dragDownByKeyboard(
			button("Drag to reorder set 1 in Bench Press"),
			"set-2",
		);

		await expect
			.element(button("Drag to reorder set 1 in Squat"))
			.toBeInTheDocument();
		await expect
			.element(button("Drag to reorder set 2 in Bench Press"))
			.toBeInTheDocument();
	});
});
