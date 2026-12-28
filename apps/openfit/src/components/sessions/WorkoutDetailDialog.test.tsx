import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useUnits } from "@/hooks/queries/use-lookups";
import { useSession } from "@/hooks/queries/use-sessions";
import { queryKeys } from "@/lib/query-keys";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import {
	createUserProfile,
	createWorkoutSession,
	type WorkoutSessionOverrides,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { regainWindowFocus } from "@/test/window-focus";
import { WorkoutDetailDialog } from "./WorkoutDetailDialog";

type Hooks = typeof import("@/hooks");

const hooks = vi.hoisted(() => ({
	useSession: vi.fn<Hooks["useSession"]>(),
	useUnits: vi.fn<Hooks["useUnits"]>(),
	useUserProfile: vi.fn<Hooks["useUserProfile"]>(),
	updateSession: vi.fn(),
	deleteSession: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useSession: hooks.useSession,
	useUnits: hooks.useUnits,
	useUserProfile: hooks.useUserProfile,
	useUpdateSession: () => ({ mutateAsync: hooks.updateSession }),
	useDeleteSession: () => ({ mutateAsync: hooks.deleteSession }),
}));

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
}));

vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: ({
		view,
		setGroups,
	}: {
		view: string;
		setGroups: unknown[];
	}) => (
		<p>
			{view}: {setGroups.length} exercises listed
		</p>
	),
}));

vi.mock("@/hooks/use-workout-rest", () => ({
	useWorkoutRest: () => ({ start: vi.fn() }),
}));

vi.mock("./RestTimer", () => ({
	RestTimer: () => <p>Rest timer</p>,
}));

const workout = (overrides: WorkoutSessionOverrides = {}) =>
	createWorkoutSession({
		id: "push",
		name: "Push day",
		impression: 4,
		startTime: new Date("2026-05-19T07:00"),
		endTime: new Date("2026-05-19T07:46"),
		setGroups: [{ sets: [{}, {}] }],
		...overrides,
	});

function renderDetail(
	props: Partial<Parameters<typeof WorkoutDetailDialog>[0]> = {},
) {
	const onClose = vi.fn();
	return {
		onClose,
		screen: render(
			<WorkoutDetailDialog
				sessionId="push"
				open
				onClose={onClose}
				{...props}
			/>,
		),
	};
}

describe("WorkoutDetailDialog", () => {
	beforeEach(() => {
		hooks.useSession.mockReturnValue(queryResult.loaded(workout()));
		hooks.useUserProfile.mockReturnValue(
			queryResult.loaded(
				createUserProfile({ bodyWeight: 90, bodyWeightUnit: "kg" }),
			),
		);
		hooks.useUnits.mockReturnValue(
			queryResult.loaded({ repetitionUnits: [], weightUnits: [] }),
		);
	});

	afterEach(() => {
		vi.clearAllMocks();
	});

	it("shows the workout's metadata, sets and badges", async () => {
		const { screen } = renderDetail({ prCount: 2 });
		const detail = (await screen).getByRole("dialog", { name: "Push day" });

		await expect.element(detail.getByText("46 min")).toBeVisible();
		await expect.element(detail.getByText("4 / 5")).toBeVisible();
		await expect.element(detail.getByText("1 exercise")).toBeVisible();
		await expect.element(detail.getByText("No notes")).toBeVisible();
		await expect.element(detail.getByText("2 PRs")).toBeVisible();
		await expect
			.element(detail.getByText("ViewSession: 1 exercises listed"))
			.toBeVisible();
	});

	it("shows Continue Workout and live sets for the workout in progress", async () => {
		hooks.useSession.mockReturnValue(
			queryResult.loaded(workout({ endTime: null, impression: null })),
		);
		const { screen } = renderDetail({ isActive: true });
		const detail = (await screen).getByRole("dialog", { name: "Push day" });

		await expect.element(detail.getByText("In Progress")).toBeVisible();
		await expect
			.element(detail.getByRole("link", { name: "Continue Workout" }))
			.toHaveAttribute("href", "/workout");
		await expect.element(detail.getByText("Rest timer")).toBeVisible();
		await expect.element(detail.getByText("Unrated")).toBeVisible();
	});

	it("shows the workout's own body weight, or that it has none", async () => {
		const stat = (view: Awaited<ReturnType<typeof render>>) =>
			view.getByRole("definition").filter({ hasText: /80\.5 kg|Not recorded/ });
		hooks.useSession.mockReturnValue(
			queryResult.loaded(workout({ bodyWeight: 80.5, bodyWeightUnit: "kg" })),
		);
		const recorded = await renderDetail().screen;
		await expect.element(recorded.getByText("Body weight")).toBeVisible();
		await expect.element(stat(recorded)).toHaveTextContent("80.5 kg");
		await recorded.unmount();

		hooks.useSession.mockReturnValue(queryResult.loaded(workout()));
		const blank = await renderDetail().screen;
		await expect.element(stat(blank)).toHaveTextContent("Not recorded");
	});

	describe("editing the body weight", () => {
		async function openEdit(overrides: WorkoutSessionOverrides = {}) {
			hooks.useSession.mockReturnValue(queryResult.loaded(workout(overrides)));
			hooks.updateSession.mockResolvedValue(workout());
			const { screen, onClose } = renderDetail();
			const view = await screen;
			await view.getByRole("button", { name: "Edit workout" }).click();
			const form = view.getByRole("dialog", { name: "Edit workout" });
			return {
				view,
				form,
				onClose,
				input: form.getByRole("textbox", { name: "Body weight" }),
				unit: form.getByRole("combobox", { name: "Body weight unit" }),
				save: form.getByRole("button", { name: "Save workout" }),
			};
		}
		const sent = () => {
			expect(hooks.updateSession).toHaveBeenCalledTimes(1);
			const { bodyWeight, bodyWeightUnit } =
				hooks.updateSession.mock.calls[0][0];
			return { bodyWeight, bodyWeightUnit };
		};
		const LB_180 = { bodyWeight: 180, bodyWeightUnit: "lb" } as const;

		it.each([
			{ workout: "a finished workout", endTime: undefined },
			{ workout: "the workout in progress", endTime: null },
		])("sets it on $workout", async ({ endTime }) => {
			const { input, unit, save } = await openEdit(
				endTime === null ? { endTime } : {},
			);
			await expect.element(input).toHaveValue("");
			await expect.element(unit).toHaveTextContent("kg");

			await input.fill("79.5");
			await save.click();

			expect(sent()).toEqual({ bodyWeight: 79.5, bodyWeightUnit: "kg" });
		});

		it("changes its unit", async () => {
			const { view, input, unit, save } = await openEdit(LB_180);
			await expect.element(input).toHaveValue("180");

			await unit.click();
			await view.getByRole("option", { name: "kg", exact: true }).click();
			await save.click();

			expect(sent()).toEqual({ bodyWeight: 180, bodyWeightUnit: "kg" });
		});

		it("clears it", async () => {
			const { input, save } = await openEdit(LB_180);

			await input.clear();
			await save.click();

			expect(sent()).toEqual({ bodyWeight: null, bodyWeightUnit: null });
		});

		it("leaves it out when only the date changes", async () => {
			const { form, save } = await openEdit(LB_180);

			await form.getByLabelText("Start date").fill("2026-05-18");
			await save.click();

			expect(sent()).toEqual({
				bodyWeight: undefined,
				bodyWeightUnit: undefined,
			});
		});

		it("rejects 0 inline and focuses the first invalid field", async () => {
			const { form, input, save } = await openEdit(LB_180);
			const name = form.getByRole("textbox", { name: "Workout name" });
			await name.fill("");
			await input.fill("0");
			await save.click();

			const error = form.getByText(
				"Enter a body weight above 0, or leave it blank.",
			);
			await expect.element(error).toBeVisible();
			await expect.element(name).toHaveFocus();

			await name.fill("Push day");
			await save.click();
			await expect.element(input).toHaveFocus();
			expect(hooks.updateSession).not.toHaveBeenCalled();
		});

		it("keeps a changed one through Escape, until it is changed back", async () => {
			const { view, input } = await openEdit(LB_180);

			await input.fill("181");
			await userEvent.keyboard("{Escape}");
			await expect.element(input).toHaveValue("181");

			await input.fill("180");
			await userEvent.keyboard("{Escape}");
			await expect
				.element(view.getByRole("dialog", { name: "Push day" }))
				.toBeVisible();
		});
	});

	describe("editing a finished workout's times", () => {
		// Both in one clock minute, which the form's fields can't tell apart.
		const START = new Date("2026-05-19T07:00:05");
		const END = new Date("2026-05-19T07:00:40");

		async function openEdit(overrides: WorkoutSessionOverrides) {
			hooks.useSession.mockReturnValue(queryResult.loaded(workout(overrides)));
			hooks.updateSession.mockResolvedValue(workout());
			const view = await renderDetail().screen;
			await view.getByRole("button", { name: "Edit workout" }).click();
			const form = view.getByRole("dialog", { name: "Edit workout" });
			return {
				form,
				save: form.getByRole("button", { name: "Save workout" }),
			};
		}
		type Form = Awaited<ReturnType<typeof openEdit>>["form"];
		const sentTimes = () => {
			expect(hooks.updateSession).toHaveBeenCalledTimes(1);
			const { startTime, endTime } = hooks.updateSession.mock.calls[0][0];
			return { startTime, endTime };
		};

		it.each([
			{
				field: "name",
				change: (form: Form) =>
					form.getByRole("textbox", { name: "Workout name" }).fill("Push A"),
				saved: { name: "Push A" },
			},
			{
				field: "notes",
				change: (form: Form) =>
					form.getByRole("textbox", { name: /Notes/ }).fill("Short one"),
				saved: { notes: "Short one" },
			},
			{
				field: "rating",
				change: (form: Form) =>
					form.getByRole("radio", { name: "1 star", exact: true }).click(),
				saved: { impression: 1 },
			},
			{
				field: "body weight",
				change: (form: Form) =>
					form.getByRole("textbox", { name: "Body weight" }).fill("80"),
				saved: { bodyWeight: 80 },
			},
		])(
			"saves a new $field when the workout ran within one minute, leaving the times alone",
			async ({ change, saved }) => {
				const { form, save } = await openEdit({
					startTime: START,
					endTime: END,
				});

				await change(form);
				await save.click();

				expect(sentTimes()).toEqual({});
				expect(hooks.updateSession).toHaveBeenCalledWith(
					expect.objectContaining(saved),
				);
			},
		);

		it("saves other changes to a workout that ends the moment it starts", async () => {
			const { form, save } = await openEdit({
				startTime: START,
				endTime: START,
			});

			await form.getByRole("textbox", { name: "Workout name" }).fill("Push A");
			await save.click();

			expect(sentTimes()).toEqual({});
		});

		it.each([
			{
				side: "start",
				label: "Start time",
				time: "06:59",
				sent: { startTime: new Date("2026-05-19T06:59").getTime() },
			},
			{
				side: "end",
				label: "End time",
				time: "07:01",
				sent: { endTime: new Date("2026-05-19T07:01").getTime() },
			},
		])(
			"sends only an edited $side, to the minute",
			async ({ label, time, sent }) => {
				const { form, save } = await openEdit({
					startTime: START,
					endTime: END,
				});

				await form.getByLabelText(label).fill(time);
				await save.click();

				expect(sentTimes()).toEqual(sent);
			},
		);

		it("checks an edited start against the seconds of the saved end", async () => {
			const { form, save } = await openEdit({
				startTime: START,
				endTime: new Date("2026-05-19T07:46:30"),
			});

			// 07:46:00 is before the saved 07:46:30, though both read 07:46.
			await form.getByLabelText("Start time").fill("07:46");
			await save.click();

			expect(sentTimes()).toEqual({
				startTime: new Date("2026-05-19T07:46").getTime(),
			});
		});

		it.each([
			{ side: "end", label: "End time", time: "07:00" },
			{ side: "start", label: "Start time", time: "07:47" },
		])(
			"rejects an edited $side that leaves the end before the start",
			async ({ label, time }) => {
				const { form, save } = await openEdit({
					startTime: START,
					endTime: new Date("2026-05-19T07:46:30"),
				});

				await form.getByLabelText(label).fill(time);
				await save.click();

				await expect
					.element(form.getByLabelText("End date"))
					.toHaveAccessibleDescription("End must be after the start.");
				expect(hooks.updateSession).not.toHaveBeenCalled();
			},
		);
	});

	it("shows a loading state until the workout arrives", async () => {
		hooks.useSession.mockReturnValue(queryResult.loading());
		const { screen } = renderDetail();

		await expect
			.element((await screen).getByRole("dialog", { name: "Loading workout" }))
			.toBeVisible();
	});

	it("validates inline and focuses the first invalid field", async () => {
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });

		const name = form.getByRole("textbox", { name: "Workout name" });
		await name.fill("  ");
		await form.getByLabelText("End time").fill("06:30");
		await form.getByRole("button", { name: "Save workout" }).click();

		await expect.element(name).toHaveFocus();
		await expect
			.element(name)
			.toHaveAccessibleDescription("Enter a workout name.");
		await expect
			.element(form.getByLabelText("End date"))
			.toHaveAccessibleDescription("End must be after the start.");

		await name.fill("Push day");
		await form.getByLabelText("End date").fill("");
		await form.getByRole("button", { name: "Save workout" }).click();
		await expect
			.element(form.getByLabelText("End date"))
			.toHaveAccessibleDescription("Enter an end date and time.");
		expect(hooks.updateSession).not.toHaveBeenCalled();
	});

	it("asks for both end fields when an unfinished workout gets only one", async () => {
		hooks.useSession.mockReturnValue(
			queryResult.loaded(workout({ endTime: null })),
		);
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });

		await form.getByLabelText("End time").fill("08:00");
		await form.getByRole("button", { name: "Save workout" }).click();
		await expect
			.element(form.getByLabelText("End date"))
			.toHaveAccessibleDescription(
				"Enter both an end date and time, or clear both.",
			);

		await form.getByLabelText("End time").fill("");
		await form.getByRole("button", { name: "Save workout" }).click();
		expect(hooks.updateSession).toHaveBeenCalledWith(
			expect.objectContaining({ endTime: undefined }),
		);
	});

	it("offers Unrated only while the workout has no rating", async () => {
		hooks.useSession.mockReturnValue(
			queryResult.loaded(workout({ impression: null })),
		);
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });

		await expect
			.element(form.getByRole("radio", { name: "Unrated" }))
			.toBeChecked();
		await form.getByRole("radio", { name: "1 star", exact: true }).click();
		await form.getByRole("radio", { name: "Unrated" }).click();
		await form.getByRole("button", { name: "Save workout" }).click();
		expect(hooks.updateSession).toHaveBeenCalledWith(
			expect.objectContaining({ impression: undefined }),
		);
	});

	it("keeps a dirty draft through Escape until it is cancelled", async () => {
		const { screen, onClose } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });
		const notes = form.getByRole("textbox", { name: /Notes/ });
		await notes.fill("Bench felt steady");

		await userEvent.keyboard("{Escape}");
		await expect.element(notes).toHaveValue("Bench felt steady");
		await expect
			.element(form.getByRole("button", { name: "Cancel edits" }))
			.toBeVisible();

		await form.getByRole("button", { name: "Cancel edits" }).click();
		await expect
			.element(view.getByRole("dialog", { name: "Push day" }))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();

		await userEvent.keyboard("{Escape}");
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("returns to a clean draft's detail on Escape", async () => {
		const { screen, onClose } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		await expect
			.element(view.getByRole("dialog", { name: "Edit workout" }))
			.toBeVisible();

		await userEvent.keyboard("{Escape}");
		await expect
			.element(view.getByRole("button", { name: "Edit workout" }))
			.toHaveFocus();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("keeps the draft and explains a failed save", async () => {
		hooks.updateSession.mockRejectedValue(new Error("offline"));
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });
		await form.getByRole("textbox", { name: "Workout name" }).fill("Push A");
		await form.getByRole("button", { name: "Save workout" }).click();

		await expect
			.element(
				form.getByText(
					"Couldn't save this workout. Check your connection and try again.",
				),
			)
			.toBeVisible();
		await expect
			.element(form.getByRole("textbox", { name: "Workout name" }))
			.toHaveValue("Push A");
	});

	it("confirms deletion in place, and Cancel returns to the detail", async () => {
		hooks.deleteSession.mockRejectedValueOnce(new Error("offline"));
		hooks.deleteSession.mockResolvedValueOnce({ success: true });
		const { screen, onClose } = renderDetail();
		const view = await screen;

		await view.getByRole("button", { name: "Delete workout" }).click();
		const confirm = view.getByRole("dialog", { name: "Delete workout?" });
		await expect
			.element(confirm.getByRole("button", { name: "Cancel" }))
			.toHaveFocus();
		await confirm.getByRole("button", { name: "Cancel" }).click();
		await expect
			.element(view.getByRole("button", { name: "Delete workout" }))
			.toHaveFocus();
		expect(hooks.deleteSession).not.toHaveBeenCalled();

		await view.getByRole("button", { name: "Delete workout" }).click();
		await confirm.getByRole("button", { name: "Delete workout" }).click();
		await expect
			.element(confirm.getByText("Couldn't delete this workout. Try again."))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();

		await confirm.getByRole("button", { name: "Delete workout" }).click();
		expect(hooks.deleteSession).toHaveBeenLastCalledWith("push");
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
	});

	it("ignores Escape and Close while the deletion is pending", async () => {
		let finish: () => void = () => undefined;
		hooks.deleteSession.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
		);
		const { screen, onClose } = renderDetail();
		const view = await screen;

		await view.getByRole("button", { name: "Delete workout" }).click();
		const confirm = view.getByRole("dialog", { name: "Delete workout?" });
		await confirm.getByRole("button", { name: "Delete workout" }).click();
		await expect
			.element(confirm.getByRole("button", { name: "Cancel" }))
			.toBeDisabled();
		await userEvent.keyboard("{Escape}");
		await confirm
			.getByRole("button", { name: /^(Close|Cancel edits)$/ })
			.click();
		await expect
			.element(confirm.getByRole("button", { name: "Deleting…" }))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();

		finish();
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
	});

	describe("when a request fails", () => {
		const failure = () => createJsonErrorResponse("Failed", { status: 500 });
		const payloads: Record<string, () => Response> = {
			"/api/sessions/push": () => createJsonSuccessResponse(workout()),
			"/api/lookups/units": () =>
				createJsonSuccessResponse({ repetitionUnits: [], weightUnits: [] }),
		};
		let respond: Record<string, () => Response | Promise<Response>>;
		let requests: string[];

		beforeEach(() => {
			respond = {};
			requests = [];
			vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
				const path = String(input);
				requests.push(path);
				return (await respond[path]?.()) ?? payloads[path]?.() ?? failure();
			});
			hooks.useSession.mockImplementation(useSession);
			hooks.useUnits.mockImplementation(useUnits);
		});

		afterEach(() => {
			focusManager.setFocused(undefined);
			vi.unstubAllGlobals();
		});

		const renderWithQueries = ({
			client = createTestQueryClient(),
			onClose = () => {},
		} = {}) =>
			render(
				<QueryClientProvider client={client}>
					<WorkoutDetailDialog sessionId="push" open onClose={onClose} />
				</QueryClientProvider>,
			);

		const notFound = () =>
			createJsonErrorResponse("Session not found", { status: 404 });
		const unitsStates = [
			["loaded", undefined],
			["still loading", () => new Promise<Response>(() => {})],
			["failed", failure],
		] as const;

		it.each(unitsStates)(
			"says a missing workout no longer exists when units have %s",
			async (_, units) => {
				respond["/api/sessions/push"] = notFound;
				if (units) respond["/api/lookups/units"] = units;
				const onClose = vi.fn();
				const screen = await renderWithQueries({ onClose });
				const dialog = screen.getByRole("dialog", {
					name: "Workout not found",
				});

				await expect
					.element(dialog.getByText("This workout no longer exists."))
					.toBeVisible();
				await expect
					.element(dialog.getByText("Loading workout…"))
					.not.toBeInTheDocument();
				await expect
					.element(dialog.getByRole("button", { name: "Try again" }))
					.not.toBeInTheDocument();
				await dialog.getByRole("button", { name: "Close" }).click();
				expect(onClose).toHaveBeenCalledOnce();
			},
		);

		it.each([
			["the workout", ["/api/sessions/push"]],
			["units", ["/api/lookups/units"]],
			["both", ["/api/sessions/push", "/api/lookups/units"]],
		])(
			"shows an error and a retry when %s cannot be loaded, then the workout",
			async (_, paths) => {
				for (const path of paths) respond[path] = failure;
				const screen = await renderWithQueries();
				const dialog = screen.getByRole("dialog", {
					name: "Workout unavailable",
				});
				const error = dialog.getByText("Couldn't load this workout.");
				await expect.element(error).toBeVisible();
				await expect
					.element(dialog.getByText("Loading workout…"))
					.not.toBeInTheDocument();

				const retry = dialog.getByRole("button", { name: "Try again" });
				await retry.click();
				await expect.element(retry).toHaveAttribute("aria-disabled", "false");
				await expect.element(error).toBeVisible();

				respond = {};
				// What a screen reader is told when focus moves.
				const focused: (string | null)[] = [];
				const record = (event: FocusEvent) =>
					focused.push((event.target as HTMLElement).textContent);
				// The retry still has focus, so this press moves it only on success.
				document.addEventListener("focusin", record);
				await retry.click();

				const loaded = screen.getByRole("dialog", { name: "Push day" });
				await expect
					.element(loaded.getByText("ViewSession: 1 exercises listed"))
					.toBeVisible();
				await expect
					.element(loaded.getByRole("heading", { name: "Push day" }))
					.toHaveFocus();
				document.removeEventListener("focusin", record);
				expect(focused).toEqual(["Push day"]);
			},
		);

		it("asks again only for what has not loaded, and keeps the focused retry until it has", async () => {
			respond["/api/lookups/units"] = failure;
			const workoutRequest = Promise.withResolvers<Response>();
			respond["/api/sessions/push"] = () => workoutRequest.promise;
			const screen = await renderWithQueries();
			const retry = screen.getByRole("button", { name: "Try again" });
			await expect.element(retry).toBeVisible();

			delete respond["/api/lookups/units"];
			await retry.click();

			await expect
				.element(screen.getByRole("status"))
				.toHaveTextContent("Loading workout…");
			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(retry).toHaveFocus();

			workoutRequest.resolve(createJsonSuccessResponse(workout()));

			await expect
				.element(screen.getByRole("heading", { name: "Push day" }))
				.toHaveFocus();
			expect(
				requests.filter((path) => path === "/api/sessions/push"),
			).toHaveLength(1);
		});

		it("offers the retry again when what was still loading then fails", async () => {
			respond["/api/lookups/units"] = failure;
			const workoutRequest = Promise.withResolvers<Response>();
			respond["/api/sessions/push"] = () => workoutRequest.promise;
			const screen = await renderWithQueries();
			const retry = screen.getByRole("button", { name: "Try again" });
			await expect.element(retry).toBeVisible();

			delete respond["/api/lookups/units"];
			await retry.click();
			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			workoutRequest.resolve(failure());

			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect
				.element(screen.getByText("Couldn't load this workout."))
				.toBeVisible();
		});

		it("shows the error when units fail again while the workout is still loading", async () => {
			respond["/api/lookups/units"] = failure;
			respond["/api/sessions/push"] = () => new Promise(() => {});
			const screen = await renderWithQueries();
			const retry = screen.getByRole("button", { name: "Try again" });
			await expect.element(retry).toBeVisible();

			await retry.click();

			await vi.waitFor(() =>
				expect(
					requests.filter((path) => path === "/api/lookups/units"),
				).toHaveLength(2),
			);
			await expect
				.element(screen.getByText("Couldn't load this workout."))
				.toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(retry).toHaveFocus();
		});

		it("keeps the focused retry when units recover by themselves while the workout is still loading", async () => {
			respond["/api/lookups/units"] = failure;
			const workoutRequest = Promise.withResolvers<Response>();
			respond["/api/sessions/push"] = () => workoutRequest.promise;
			const client = createTestQueryClient();
			const screen = await renderWithQueries({ client });
			const retry = screen.getByRole("button", { name: "Try again" });
			await expect.element(retry).toBeVisible();
			(retry.element() as HTMLButtonElement).focus();

			delete respond["/api/lookups/units"];
			await client.refetchQueries({ queryKey: queryKeys.lookups.units() });

			await expect
				.element(screen.getByRole("status"))
				.toHaveTextContent("Loading workout…");
			await expect.element(retry).toHaveFocus();

			workoutRequest.resolve(createJsonSuccessResponse(workout()));

			await expect
				.element(screen.getByRole("heading", { name: "Push day" }))
				.toHaveFocus();
		});

		it("shows another workout's error, not the retry pressed for the last one", async () => {
			respond["/api/sessions/push"] = failure;
			respond["/api/sessions/pull"] = failure;
			const client = createTestQueryClient();
			const host = (sessionId: string) => (
				<QueryClientProvider client={client}>
					<WorkoutDetailDialog sessionId={sessionId} open onClose={() => {}} />
				</QueryClientProvider>
			);
			const screen = await render(host("push"));
			const retry = screen.getByRole("button", { name: "Try again" });
			await expect.element(retry).toBeVisible();
			respond["/api/sessions/push"] = () => new Promise(() => {});
			await retry.click();
			await expect.element(retry).toHaveAttribute("aria-disabled", "true");

			await screen.rerender(host("pull"));

			await expect
				.element(screen.getByText("Couldn't load this workout."))
				.toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		});

		it("shows the loading state while units are loading for the first time", async () => {
			respond["/api/lookups/units"] = () => new Promise(() => {});
			const screen = await renderWithQueries();
			const dialog = screen.getByRole("dialog", { name: "Loading workout" });

			await expect
				.element(dialog.getByRole("status"))
				.toHaveTextContent("Loading workout…");
			await expect
				.element(dialog.getByRole("button", { name: "Try again" }))
				.not.toBeInTheDocument();
		});

		it.each(unitsStates)(
			"ends a retry that finds no workout on the not-found title when units have %s",
			async (_, units) => {
				respond["/api/sessions/push"] = failure;
				if (units) respond["/api/lookups/units"] = units;
				const screen = await renderWithQueries();
				const retry = screen.getByRole("button", { name: "Try again" });
				await expect.element(retry).toBeVisible();

				respond["/api/sessions/push"] = notFound;
				await retry.click();

				const dialog = screen.getByRole("dialog", {
					name: "Workout not found",
				});
				await expect
					.element(dialog.getByRole("heading", { name: "Workout not found" }))
					.toHaveFocus();
				await expect
					.element(dialog.getByText("This workout no longer exists."))
					.toBeVisible();
				await expect.element(retry).not.toBeInTheDocument();
			},
		);

		it.each(["detail", "unsaved edit", "delete confirmation"])(
			"drops the workout for not-found when a refetch from the %s returns it",
			async (from) => {
				const onClose = vi.fn();
				const screen = await renderWithQueries({ onClose });
				await expect
					.element(screen.getByRole("dialog", { name: "Push day" }))
					.toBeVisible();
				if (from === "unsaved edit") {
					await screen.getByRole("button", { name: "Edit workout" }).click();
					await screen
						.getByRole("textbox", { name: "Workout name" })
						.fill("Push A");
				}
				if (from === "delete confirmation") {
					await screen.getByRole("button", { name: "Delete workout" }).click();
				}

				respond["/api/sessions/push"] = notFound;
				regainWindowFocus();

				const dialog = screen.getByRole("dialog", {
					name: "Workout not found",
				});
				await expect
					.element(dialog.getByText("This workout no longer exists."))
					.toBeVisible();
				await expect
					.element(dialog.getByText(/May 19, 2026/))
					.not.toBeInTheDocument();
				await expect
					.element(dialog.getByRole("button", { name: "Delete workout" }))
					.not.toBeInTheDocument();
				// One press closes: there is no draft or confirmation left to leave.
				await dialog.getByRole("button", { name: "Close" }).click();
				expect(onClose).toHaveBeenCalledOnce();
			},
		);

		it("keeps the workout on screen while a deletion started here refreshes its record", async () => {
			const client = createTestQueryClient();
			const refresh = Promise.withResolvers<void>();
			// Like the real deletion, empties the record before it settles.
			hooks.deleteSession.mockImplementationOnce(() => {
				client.setQueryData(queryKeys.sessions.detail("push"), null);
				return refresh.promise;
			});
			const onClose = vi.fn();
			const screen = await renderWithQueries({ client, onClose });
			await screen.getByRole("button", { name: "Delete workout" }).click();
			const confirm = screen.getByRole("dialog", { name: "Delete workout?" });
			await confirm.getByRole("button", { name: "Delete workout" }).click();

			await expect
				.element(confirm.getByRole("button", { name: "Deleting…" }))
				.toBeVisible();
			await expect.element(confirm.getByText("Push day")).toBeVisible();

			refresh.resolve();
			await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
			// This host leaves the dialog open, as one does while it closes.
			await expect.element(screen.getByText("Push day").first()).toBeVisible();
			await expect
				.element(screen.getByText("This workout no longer exists."))
				.not.toBeInTheDocument();
		});

		it("says a workout deleted here no longer exists if it is chosen again", async () => {
			const client = createTestQueryClient();
			hooks.deleteSession.mockImplementationOnce(async () => {
				client.setQueryData(queryKeys.sessions.detail("push"), null);
				respond["/api/sessions/push"] = notFound;
			});
			const onClose = vi.fn();
			// Like the dashboard and Logs, keeps the dialog mounted between workouts.
			const host = (sessionId: string | undefined) => (
				<QueryClientProvider client={client}>
					<WorkoutDetailDialog
						sessionId={sessionId}
						open={Boolean(sessionId)}
						onClose={onClose}
					/>
				</QueryClientProvider>
			);
			const screen = await render(host("push"));
			await screen.getByRole("button", { name: "Delete workout" }).click();
			await screen
				.getByRole("dialog", { name: "Delete workout?" })
				.getByRole("button", { name: "Delete workout" })
				.click();
			await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());

			await screen.rerender(host(undefined));
			await screen.rerender(host("push"));

			await expect
				.element(screen.getByRole("dialog", { name: "Workout not found" }))
				.toBeVisible();
		});

		it("keeps the workout on screen when a background refetch fails", async () => {
			const screen = await renderWithQueries();
			const dialog = screen.getByRole("dialog", { name: "Push day" });
			await expect.element(dialog).toBeVisible();

			respond["/api/sessions/push"] = failure;
			const before = requests.length;
			regainWindowFocus();
			await vi.waitFor(() => expect(requests.length).toBeGreaterThan(before));

			await expect.element(dialog.getByText("46 min")).toBeVisible();
			await expect
				.element(dialog.getByRole("button", { name: "Try again" }))
				.not.toBeInTheDocument();
		});
	});
});
