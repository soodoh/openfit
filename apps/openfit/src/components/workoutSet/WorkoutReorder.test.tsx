import {
	defaultScheduler,
	notifyManager,
	QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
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

const inOrderOf = <Item extends { id: string }>(
	items: Item[],
	ids: string[],
): Item[] =>
	ids.flatMap((id, order) =>
		items.filter((item) => item.id === id).map((item) => ({ ...item, order })),
	);

/** Saves reorders as the server would, and records the other requests for the session. */
function stubServer() {
	let stored: WorkoutSession = structuredClone(saved);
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
				? inOrderOf(stored.setGroups, body.setGroupIds)
				: stored.setGroups.map((group) =>
						group.id === body.setGroupId
							? { ...group, sets: inOrderOf(group.sets, body.setIds) }
							: group,
					),
		};
		return createJsonSuccessResponse(stored);
	});
	return server;
}

function Session() {
	const { data } = useSession("session-1");
	return data ? (
		<WorkoutList
			view={ListView.CurrentSession}
			sessionOrDayId={data.id}
			setGroups={data.setGroups}
			units={units}
			startRestTimer={vi.fn()}
		/>
	) : null;
}

async function renderSession() {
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
	cache(saved);
	await render(
		<QueryClientProvider client={queryClient}>
			<Session />
			<Toaster />
		</QueryClientProvider>,
	);
	await page.getByRole("switch", { name: "Reorder exercises" }).click();
	return { cache };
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

/** A reorder waits for `release` before the server answers it. */
function holdReorder(server: ReturnType<typeof stubServer>) {
	const answer = Promise.withResolvers<void>();
	server.onReorder = () => answer.promise;
	return answer.resolve;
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
			const release = holdReorder(server);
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
				const answer = Promise.withResolvers<void>();
				server.onReorder = () =>
					result === "saved"
						? answer.promise
						: answer.promise.then(() => Promise.reject(new Error("Refused")));
				await renderSession();

				await button(move).click();
				await openSetDetails();
				await expect
					.element(deleteSet())
					.toHaveAttribute("aria-disabled", "true");
				answer.resolve();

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
			const release = holdReorder(server);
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
