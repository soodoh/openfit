import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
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

type Load = () => Promise<Response>;

const loadDay: Load = async () =>
	createJsonSuccessResponse(createRoutineDayDetail({ id: day.id }));
const loadUnits: Load = async () =>
	createJsonSuccessResponse({ repetitionUnits: [], weightUnits: [] });
const failure: Load = async () => createJsonErrorResponse("Failed");

async function renderEditor({
	routineDay = loadDay,
	units = loadUnits,
}: {
	routineDay?: Load;
	units?: Load;
} = {}) {
	const loads = {
		routineDay: vi.fn(routineDay),
		units: vi.fn(units),
	};
	vi.stubGlobal("fetch", (input: RequestInfo | URL) =>
		String(input) === "/api/lookups/units" ? loads.units() : loads.routineDay(),
	);
	const queryClient = createTestQueryClient();
	const screen = await render(
		<QueryClientProvider client={queryClient}>
			<RoutineDayEditor day={day} announce={vi.fn()} onDeleted={vi.fn()} />
		</QueryClientProvider>,
	);
	return {
		loads,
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
			routineDay: () => new Promise(() => {}),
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
		["day", ["routineDay"]],
		["units", ["units"]],
		["both", ["routineDay", "units"]],
	] as const)(
		"recovers on retry after the %s request fails, moving focus to the day name",
		async (_, failing) => {
			const succeeding = { routineDay: loadDay, units: loadUnits };
			const editor = await renderEditor(
				Object.fromEntries(failing.map((request) => [request, failure])),
			);
			await expect.element(editor.retry).toBeVisible();
			const requested = Promise.withResolvers<void>();
			for (const request of failing) {
				editor.loads[request].mockImplementation(async () => {
					await requested.promise;
					return succeeding[request]();
				});
			}

			await editor.retry.click();

			await expect
				.element(editor.retry)
				.toHaveAttribute("aria-disabled", "true");
			await expect.element(editor.retry).toHaveFocus();
			requested.resolve();
			await expect.element(editor.exercises).toBeVisible();
			await expect.element(editor.name).toHaveFocus();
			await expect.element(editor.retry).not.toBeInTheDocument();
			await expect.element(editor.spinner).not.toBeInTheDocument();
		},
	);

	it("retries a failed request while the other is still on its first load", async () => {
		const editor = await renderEditor({
			routineDay: failure,
			units: () => new Promise(() => {}),
		});
		await expect.element(editor.retry).toBeVisible();
		await expect
			.element(editor.retry)
			.toHaveAttribute("aria-disabled", "false");

		await editor.retry.click();

		await vi.waitFor(() =>
			expect(editor.loads.routineDay).toHaveBeenCalledTimes(2),
		);
	});

	it("keeps the error when a retry fails again while the other request is still on its first load", async () => {
		const editor = await renderEditor({
			routineDay: failure,
			units: () => new Promise(() => {}),
		});
		await expect.element(editor.retry).toBeVisible();

		await editor.retry.click();

		await vi.waitFor(() =>
			expect(editor.loads.routineDay).toHaveBeenCalledTimes(2),
		);
		await expect.element(editor.status).toBeVisible();
		await expect
			.element(editor.retry)
			.toHaveAttribute("aria-disabled", "false");
		expect(editor.loads.units).toHaveBeenCalledTimes(1);
	});

	it("keeps the focused retry when one request recovers by itself during the other's first load", async () => {
		const firstUnits = Promise.withResolvers<Response>();
		const editor = await renderEditor({
			routineDay: failure,
			units: () => firstUnits.promise,
		});
		await expect.element(editor.retry).toBeVisible();
		(editor.retry.element() as HTMLElement).focus();
		editor.loads.routineDay.mockImplementation(loadDay);

		await editor.queryClient.refetchQueries({
			queryKey: queryKeys.routineDays.detail("upper"),
		});

		await expect.element(editor.status).not.toBeInTheDocument();
		await expect.element(editor.retry).toHaveFocus();
		firstUnits.resolve(await loadUnits());
		await expect.element(editor.exercises).toBeVisible();
		await expect.element(editor.name).toHaveFocus();
		await expect.element(editor.retry).not.toBeInTheDocument();
	});

	it("leaves focus alone when the retry didn't have it", async () => {
		const editor = await renderEditor({ routineDay: failure });
		await expect.element(editor.retry).toBeVisible();
		editor.loads.routineDay.mockImplementation(loadDay);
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

		await vi.waitFor(() => expect(editor.loads.units).toHaveBeenCalledTimes(2));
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
		editor.loads.routineDay.mockImplementation(failure);
		editor.loads.units.mockImplementation(failure);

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
