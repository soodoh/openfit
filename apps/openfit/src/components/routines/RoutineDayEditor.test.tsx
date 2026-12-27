import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import {
	type FetchAnswer,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import { createRoutineDayDetail } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { regainWindowFocus } from "@/test/window-focus";
import { RoutineDayEditor } from "./RoutineDayEditor";

/** Stands in for the day's exercise groups. */
vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: ({ sessionOrDayId }: { sessionOrDayId: string }) => (
		<p>{`Exercises of ${sessionOrDayId}`}</p>
	),
}));

const day = { id: "upper", description: "Upper body", weekdays: [1] };

const DAY = "/api/routine-days/upper";
const UNITS = "/api/lookups/units";

const loadDay = succeedWith(createRoutineDayDetail({ id: day.id }));
const loadUnits = succeedWith({ repetitionUnits: [], weightUnits: [] });
const failure = failWith(400);

async function renderEditor({
	routineDay = loadDay,
	units = loadUnits,
}: {
	routineDay?: FetchAnswer;
	units?: FetchAnswer;
} = {}) {
	const api = stubFetch({ [DAY]: routineDay, [UNITS]: units });
	const queryClient = createTestQueryClient();
	const screen = await render(
		<QueryClientProvider client={queryClient}>
			<RoutineDayEditor day={day} announce={vi.fn()} onDeleted={vi.fn()} />
		</QueryClientProvider>,
	);
	return {
		api,
		queryClient,
		status: screen.getByText("Could not load the day's exercises."),
		retry: screen.getByRole("button", { name: "Retry loading exercises" }),
		spinner: screen.getByLabelText("Loading exercises"),
		exercises: screen.getByText("Exercises of upper"),
		name: screen.getByRole("textbox", { name: "Day name" }),
		monday: screen.getByRole("button", { name: "Monday" }),
		deleteDay: screen.getByRole("button", { name: "Delete day: Upper body" }),
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
	focusManager.setFocused(undefined);
});

describe("RoutineDayEditor", () => {
	it("shows a spinner while the exercises first load", async () => {
		const editor = await renderEditor({
			routineDay: holdAnswer(),
		});

		await expect.element(editor.spinner).toBeVisible();
		await expect.element(editor.retry).not.toBeInTheDocument();
	});

	it.each([
		["day", { routineDay: failure }],
		["units", { units: failure }],
		["both", { routineDay: failure, units: failure }],
	])(
		"replaces the spinner with an error and a retry when the %s request fails",
		async (_, requests) => {
			const editor = await renderEditor(requests);

			await expect.element(editor.status).toBeVisible();
			await expect.element(editor.retry).toBeVisible();
			await expect.element(editor.spinner).not.toBeInTheDocument();
			await expect.element(editor.exercises).not.toBeInTheDocument();
			await expect.element(editor.name).toBeEnabled();
			await expect.element(editor.monday).toBeEnabled();
			await expect.element(editor.deleteDay).toBeEnabled();
		},
	);

	it.each([
		["day", [DAY]],
		["units", [UNITS]],
		["both", [DAY, UNITS]],
	])(
		"recovers on retry after the %s request fails, moving focus to the day name",
		async (_, failing) => {
			const editor = await renderEditor({
				routineDay: failing.includes(DAY) ? failure : loadDay,
				units: failing.includes(UNITS) ? failure : loadUnits,
			});
			await expect.element(editor.retry).toBeVisible();
			const requested = failing.map((path) => {
				const held = holdAnswer();
				editor.api.answer(path, held);
				return { held, answer: path === DAY ? loadDay : loadUnits };
			});

			await editor.retry.click();

			await expect
				.element(editor.retry)
				.toHaveAttribute("aria-disabled", "true");
			await expect.element(editor.retry).toHaveFocus();
			for (const { held, answer } of requested) held.release(answer);
			await expect.element(editor.exercises).toBeVisible();
			await expect.element(editor.name).toHaveFocus();
			await expect.element(editor.retry).not.toBeInTheDocument();
			await expect.element(editor.spinner).not.toBeInTheDocument();
		},
	);

	it("retries a failed request while the other is still on its first load", async () => {
		const editor = await renderEditor({
			routineDay: failure,
			units: holdAnswer(),
		});
		await expect.element(editor.retry).toBeVisible();
		await expect
			.element(editor.retry)
			.toHaveAttribute("aria-disabled", "false");

		await editor.retry.click();

		await vi.waitFor(() => expect(editor.api.calls(DAY)).toHaveLength(2));
	});

	it("keeps the error when a retry fails again while the other request is still on its first load", async () => {
		const editor = await renderEditor({
			routineDay: failure,
			units: holdAnswer(),
		});
		await expect.element(editor.retry).toBeVisible();

		await editor.retry.click();

		await vi.waitFor(() => expect(editor.api.calls(DAY)).toHaveLength(2));
		await expect.element(editor.status).toBeVisible();
		await expect
			.element(editor.retry)
			.toHaveAttribute("aria-disabled", "false");
		expect(editor.api.calls(UNITS)).toHaveLength(1);
	});

	it("keeps the focused retry when one request recovers by itself during the other's first load", async () => {
		const firstUnits = holdAnswer();
		const editor = await renderEditor({
			routineDay: failure,
			units: firstUnits,
		});
		await expect.element(editor.retry).toBeVisible();
		(editor.retry.element() as HTMLElement).focus();
		editor.api.answer(DAY, loadDay);

		await editor.queryClient.refetchQueries({
			queryKey: queryKeys.routineDays.detail("upper"),
		});

		await expect.element(editor.status).not.toBeInTheDocument();
		await expect.element(editor.retry).toHaveFocus();
		firstUnits.release(loadUnits);
		await expect.element(editor.exercises).toBeVisible();
		await expect.element(editor.name).toHaveFocus();
		await expect.element(editor.retry).not.toBeInTheDocument();
	});

	it("leaves focus alone when the retry didn't have it", async () => {
		const editor = await renderEditor({ routineDay: failure });
		await expect.element(editor.retry).toBeVisible();
		editor.api.answer(DAY, loadDay);
		(editor.monday.element() as HTMLElement).focus();

		regainWindowFocus();

		await expect.element(editor.exercises).toBeVisible();
		await expect.element(editor.monday).toHaveFocus();
		await expect.element(editor.retry).not.toBeInTheDocument();
	});

	it("keeps the error and offers another retry when a retry fails", async () => {
		const editor = await renderEditor({ units: failure });
		await expect.element(editor.retry).toBeVisible();

		await editor.retry.click();

		await vi.waitFor(() => expect(editor.api.calls(UNITS)).toHaveLength(2));
		await expect.element(editor.status).toBeVisible();
		await expect
			.element(editor.retry)
			.toHaveAttribute("aria-disabled", "false");
		await expect.element(editor.retry).toHaveFocus();
		await expect.element(editor.spinner).not.toBeInTheDocument();
	});

	it("keeps the exercises on screen when a background refetch fails", async () => {
		const editor = await renderEditor();
		await expect.element(editor.exercises).toBeVisible();
		editor.api.answer(DAY, failure);
		editor.api.answer(UNITS, failure);

		await editor.queryClient.refetchQueries();

		expect(
			editor.queryClient.getQueryState(queryKeys.routineDays.detail("upper"))
				?.status,
		).toBe("error");
		expect(
			editor.queryClient.getQueryState(queryKeys.lookups.units())?.status,
		).toBe("error");
		await expect.element(editor.exercises).toBeVisible();
		await expect.element(editor.retry).not.toBeInTheDocument();
	});
});
