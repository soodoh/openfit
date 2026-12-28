import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	clearRestTimerState,
	loadRestTimerState,
	saveRestTimerState,
} from "@/lib/rest-timer-storage";
import { getToastsSnapshot, toast } from "@/lib/toast";
import {
	createUserProfile,
	createWorkoutSession,
	type WorkoutSessionOverrides,
} from "@/test/fixtures";
import { queryResult } from "@/test/query-result";
import {
	FinishSessionModal,
	formatElapsedDuration,
} from "./FinishSessionModal";

const mockNavigate = vi.fn();
const mockFinishSession = vi.fn();
const mockUseUserProfile = vi.fn<typeof import("@/hooks").useUserProfile>();

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => mockNavigate,
}));

vi.mock("@/hooks", () => ({
	useFinishSession: () => ({ mutateAsync: mockFinishSession }),
	useUserProfile: () => mockUseUserProfile(),
}));

const baseSession = createWorkoutSession({
	name: "Upper Push",
	notes: "Felt strong",
	impression: 4,
	startTime: new Date("2026-04-10T10:00:00.000Z"),
	setGroups: [
		{
			sets: [
				{ reps: 10, weight: 135.125, completed: true },
				{
					reps: 5,
					weight: 60,
					weightUnit: { id: "kg", name: "kg" },
					completed: true,
				},
				{ reps: 8, weight: 155, completed: false },
			],
		},
	],
});

describe("finish-session-modal helpers", () => {
	it("formats elapsed durations cleanly for minutes, hours, and negative diffs", () => {
		const start = "2026-04-10T10:00:00.000Z";
		const startMs = Date.parse(start);
		expect(formatElapsedDuration(start, startMs + 45 * 60_000)).toBe("45 min");
		expect(formatElapsedDuration(start, startMs + 95 * 60_000)).toBe("1h 35m");
		expect(formatElapsedDuration(start, startMs - 5_000)).toBe("0 min");
	});
});

describe("FinishSessionModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		clearRestTimerState(baseSession.id);
		mockFinishSession.mockResolvedValue(createWorkoutSession());
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
	});

	it("renders workout stats, supports rating and notes edits, and cancels cleanly", async () => {
		const onOpenChange = vi.fn();
		const screen = await render(
			<FinishSessionModal
				session={baseSession}
				open
				onOpenChange={onOpenChange}
			/>,
		);

		await expect.element(screen.getByText("2 / 3")).toBeInTheDocument();
		await expect
			.element(screen.getByText("1,351.3 lb · 300 kg"))
			.toBeInTheDocument();

		const star5 = screen.getByRole("button", { name: "Set rating 5" });
		await userEvent.hover(star5);
		await userEvent.unhover(star5);
		await userEvent.click(star5);

		await userEvent.click(screen.getByRole("button", { name: "Clear rating" }));
		await userEvent.click(screen.getByRole("button", { name: "Keep logging" }));

		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(mockFinishSession).not.toHaveBeenCalled();
	});

	it.each<{ kind: string; session: WorkoutSessionOverrides; label: string }>([
		{
			kind: "plain, weighted and assisted sets at 180 lb",
			session: {
				bodyWeight: 180,
				bodyWeightUnit: "lb",
				setGroups: [
					{
						sets: [
							{ exercise: { loadType: "bodyweight" }, weight: 0, reps: 12 },
							{ exercise: { loadType: "bodyweight" }, weight: 25, reps: 5 },
							{ exercise: { loadType: "assisted" }, weight: 60, reps: 8 },
						],
					},
				],
			},
			// 2,160 + 1,025 + 960.
			label: "4,145 lb",
		},
		{
			kind: "a set in lb and one in Body Weight at 80 kg",
			session: {
				bodyWeight: 80,
				bodyWeightUnit: "kg",
				setGroups: [
					{
						sets: [
							{ exercise: { loadType: "bodyweight" }, weight: 25, reps: 8 },
							{
								exercise: { loadType: "bodyweight" },
								weight: 500,
								weightUnit: { id: "bw", name: "Body Weight" },
								reps: 10,
							},
						],
					},
				],
			},
			label: "1,611 lb · 800 kg",
		},
		{
			kind: "sets without a body weight, from added weight only",
			session: {
				setGroups: [
					{
						sets: [
							{ exercise: { loadType: "bodyweight" }, weight: 0, reps: 12 },
							{ exercise: { loadType: "bodyweight" }, weight: 25, reps: 5 },
							{ exercise: { loadType: "assisted" }, weight: 60, reps: 8 },
						],
					},
				],
			},
			label: "125 lb",
		},
	])("shows the volume of $kind", async ({ session, label }) => {
		const setGroups = session.setGroups?.map((group) => ({
			...group,
			sets: group.sets?.map((set) => ({ ...set, completed: true })),
		}));
		const screen = await render(
			<FinishSessionModal
				session={createWorkoutSession({ ...session, setGroups })}
				open
				onOpenChange={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByText(label, { exact: true }))
			.toBeVisible();
	});

	it("shows template sync option unchecked by default and syncs when checked", async () => {
		const onOpenChange = vi.fn();
		saveRestTimerState(baseSession.id, {
			endTimeMs: Date.now() + 60_000,
			totalSeconds: 60,
			muted: false,
		});

		const sessionWithTemplate = {
			...baseSession,
			templateId: "day-1",
			impression: null,
			notes: "",
		};

		const screen = await render(
			<FinishSessionModal
				session={sessionWithTemplate}
				open
				onOpenChange={onOpenChange}
			/>,
		);

		const syncCheckbox = screen.getByRole("checkbox", {
			name: "Update routine template with changes",
		});
		await expect.element(syncCheckbox).not.toBeChecked();
		await expect
			.element(screen.getByRole("checkbox", { name: "Save as a new routine" }))
			.not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Set rating 5" }));
		await userEvent.fill(screen.getByLabelText("Notes"), "Great progression");
		await userEvent.click(syncCheckbox);
		await userEvent.click(
			screen.getByRole("button", { name: "Finish Workout" }),
		);

		await vi.waitFor(() => {
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" });
		});

		expect(mockFinishSession.mock.calls).toEqual([
			[
				{
					id: "session-1",
					endTime: expect.any(Number),
					notes: "Great progression",
					impression: 5,
					routine: { action: "update" },
				},
			],
		]);
		expect(loadRestTimerState(baseSession.id)).toBeNull();
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(getToastsSnapshot()).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					title: "Routine template updated",
					variant: "success",
				}),
			]),
		);
	});

	it("saves ad-hoc workout as a new routine with custom name when checked", async () => {
		const onOpenChange = vi.fn();

		const screen = await render(
			<FinishSessionModal
				session={baseSession}
				open
				onOpenChange={onOpenChange}
			/>,
		);

		const saveCheckbox = screen.getByRole("checkbox", {
			name: "Save as a new routine",
		});
		await expect.element(saveCheckbox).not.toBeChecked();
		await userEvent.click(saveCheckbox);

		const nameInput = screen.getByLabelText("Routine Name");
		await expect.element(nameInput).toHaveValue("Upper Push");
		await userEvent.clear(nameInput);
		await userEvent.fill(nameInput, "My Custom Push");

		await userEvent.click(
			screen.getByRole("button", { name: "Finish Workout" }),
		);

		await vi.waitFor(() => {
			expect(mockFinishSession).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					id: "session-1",
					routine: { action: "create", name: "My Custom Push" },
				}),
			);
		});

		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" });
		expect(getToastsSnapshot()).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					title: "Saved as new routine",
					description: '"My Custom Push" is now available in your routines.',
					variant: "success",
				}),
			]),
		);
	});

	it("clears a saved rating and leaves the routine alone when neither is chosen", async () => {
		const screen = await render(
			<FinishSessionModal session={baseSession} open onOpenChange={vi.fn()} />,
		);

		await userEvent.click(screen.getByRole("button", { name: "Clear rating" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Finish Workout" }),
		);

		await vi.waitFor(() =>
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" }),
		);
		expect(mockFinishSession).toHaveBeenCalledExactlyOnceWith({
			id: "session-1",
			endTime: expect.any(Number),
			notes: "Felt strong",
			impression: null,
		});
		expect(getToastsSnapshot()).toEqual([]);
	});

	it("offers no volume or routine for a workout without exercises", async () => {
		const screen = await render(
			<FinishSessionModal
				session={{ ...baseSession, setGroups: [] }}
				open
				onOpenChange={vi.fn()}
			/>,
		);

		await expect.element(screen.getByText("—")).toBeInTheDocument();
		await expect
			.element(screen.getByRole("checkbox", { name: "Save as a new routine" }))
			.not.toBeInTheDocument();
	});

	it("keeps the dialog open with every entry when finishing fails, and retries inline", async () => {
		const onOpenChange = vi.fn();
		mockFinishSession.mockRejectedValueOnce(new Error("Network offline"));
		saveRestTimerState(baseSession.id, {
			endTimeMs: Date.now() + 60_000,
			totalSeconds: 60,
			muted: false,
		});

		const screen = await render(
			<FinishSessionModal
				session={baseSession}
				open
				onOpenChange={onOpenChange}
			/>,
		);

		const notes = screen.getByRole("textbox", { name: "Notes" });
		const rating = screen.getByRole("button", { name: "Set rating 2" });
		const saveAsRoutine = screen.getByRole("checkbox", {
			name: "Save as a new routine",
		});
		const routineName = screen.getByLabelText("Routine Name");
		const finish = screen.getByRole("button", { name: "Finish Workout" });
		await notes.fill("Keep this draft");
		await rating.click();
		await saveAsRoutine.click();
		await routineName.fill("Keep this name");
		await finish.click();

		await expect
			.element(
				screen.getByText(
					"Failed to finish workout. Try again. Network offline",
				),
			)
			.toBeVisible();
		await expect.element(notes).toHaveValue("Keep this draft");
		await expect.element(rating).toHaveAttribute("aria-pressed", "true");
		await expect.element(saveAsRoutine).toBeChecked();
		await expect.element(routineName).toHaveValue("Keep this name");
		expect(getToastsSnapshot()).toEqual([]);
		expect(onOpenChange).not.toHaveBeenCalled();
		expect(mockNavigate).not.toHaveBeenCalled();
		expect(loadRestTimerState(baseSession.id)).not.toBeNull();

		await finish.click();
		await vi.waitFor(() =>
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" }),
		);
		expect(mockFinishSession).toHaveBeenLastCalledWith(
			expect.objectContaining({
				notes: "Keep this draft",
				impression: 2,
				routine: { action: "create", name: "Keep this name" },
			}),
		);
		expect(loadRestTimerState(baseSession.id)).toBeNull();
	});
});

/** A workout of one completed set of pull-ups, without a body weight. */
const pullUpSession = createWorkoutSession({
	setGroups: [
		{
			sets: [
				{
					exercise: { loadType: "bodyweight" },
					weight: 0,
					reps: 10,
					completed: true,
				},
			],
		},
	],
});

describe("FinishSessionModal body weight prompt", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockFinishSession.mockResolvedValue(createWorkoutSession());
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
	});

	const renderDialog = (session = pullUpSession) =>
		render(
			<FinishSessionModal session={session} open onOpenChange={vi.fn()} />,
		);

	it.each([
		{ sets: "bodyweight", loadType: "bodyweight", completed: true, asks: 1 },
		{ sets: "assisted", loadType: "assisted", completed: true, asks: 1 },
		{ sets: "unlogged", loadType: "bodyweight", completed: false, asks: 0 },
		{ sets: "external", loadType: "external", completed: true, asks: 0 },
	] as const)(
		"asks $asks time(s) for a workout with $sets sets",
		async ({ loadType, completed, asks }) => {
			const screen = await renderDialog(
				createWorkoutSession({
					setGroups: [{ sets: [{ exercise: { loadType }, completed }] }],
				}),
			);
			await expect
				.element(screen.getByRole("button", { name: "Finish Workout" }))
				.toBeVisible();

			expect(
				screen.getByRole("textbox", { name: "Body weight" }).elements(),
			).toHaveLength(asks);
		},
	);

	it("doesn't ask when the session has a body weight", async () => {
		const screen = await renderDialog({
			...pullUpSession,
			bodyWeight: 180,
			bodyWeightUnit: "lb",
		});

		await expect.element(screen.getByText("1,800 lb")).toBeVisible();
		await expect
			.element(screen.getByRole("textbox", { name: "Body weight" }))
			.not.toBeInTheDocument();
	});

	it.each([
		{ defaultUnit: "kg", preselected: "kg" },
		{ defaultUnit: "lb", preselected: "lb" },
		{ defaultUnit: "Plates", preselected: "lb" },
		{ defaultUnit: undefined, preselected: "lb" },
	])(
		"preselects $preselected for the default weight unit $defaultUnit",
		async ({ defaultUnit, preselected }) => {
			mockUseUserProfile.mockReturnValue(
				queryResult.loaded(
					createUserProfile({
						defaultWeightUnit: defaultUnit
							? { id: defaultUnit, name: defaultUnit }
							: null,
					}),
				),
			);
			const screen = await renderDialog();

			await expect
				.element(screen.getByRole("combobox", { name: "Body weight unit" }))
				.toHaveTextContent(preselected);
		},
	);

	it("counts an entered body weight in the volume before finishing", async () => {
		const screen = await renderDialog();
		const field = screen.getByRole("textbox", { name: "Body weight" });
		const volume = (label: string) =>
			expect.element(screen.getByText(label, { exact: true })).toBeVisible();

		await volume("—");
		await field.fill("180");
		await volume("1,800 lb");
		await screen.getByRole("combobox", { name: "Body weight unit" }).click();
		await screen.getByRole("option", { name: "kg" }).click();
		await volume("3,968.3 lb");
		await field.fill("heavy");
		await volume("—");
	});

	it("sends the entered body weight, and counts it as unsaved", async () => {
		const screen = await renderDialog();
		await expect
			.element(screen.getByRole("button", { name: "Close" }))
			.toBeVisible();

		await screen.getByRole("textbox", { name: "Body weight" }).fill("80,5");
		await expect
			.element(screen.getByRole("button", { name: "Cancel edits" }))
			.toBeVisible();
		await screen.getByRole("button", { name: "Finish Workout" }).click();

		await vi.waitFor(() =>
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" }),
		);
		expect(mockFinishSession).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ bodyWeight: 80.5, bodyWeightUnit: "lb" }),
		);
	});

	it.each([
		{ blank: "untouched", entry: "" },
		{ blank: "only spaces", entry: "  " },
	])(
		"finishes without a body weight when the field is $blank",
		async ({ entry }) => {
			const screen = await renderDialog();

			await screen.getByRole("textbox", { name: "Body weight" }).fill(entry);
			await screen.getByRole("button", { name: "Finish Workout" }).click();

			await vi.waitFor(() =>
				expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" }),
			);
			expect(mockFinishSession).toHaveBeenCalledExactlyOnceWith({
				id: pullUpSession.id,
				endTime: expect.any(Number),
				notes: "",
				impression: null,
			});
		},
	);

	it.each(["0", "-5", "heavy"])(
		"shows an error and doesn't finish for %s",
		async (entry) => {
			const screen = await renderDialog();
			const field = screen.getByRole("textbox", { name: "Body weight" });
			const error = screen.getByText(
				"Enter a body weight above 0, or leave it blank.",
			);

			await field.fill(entry);
			await screen.getByRole("button", { name: "Finish Workout" }).click();

			await expect.element(error).toBeVisible();
			await expect.element(field).toHaveFocus();
			expect(mockFinishSession).not.toHaveBeenCalled();

			await field.fill("80");
			await expect.element(error).not.toBeInTheDocument();
		},
	);

	it("keeps the entry when finishing fails, and sends it again", async () => {
		mockFinishSession.mockRejectedValueOnce(new Error("Network offline"));
		const screen = await renderDialog();
		const field = screen.getByRole("textbox", { name: "Body weight" });
		const finish = screen.getByRole("button", { name: "Finish Workout" });

		await field.fill("80");
		await finish.click();
		await expect
			.element(screen.getByText(/Failed to finish workout/))
			.toBeVisible();
		await expect.element(field).toHaveValue("80");

		await finish.click();
		await vi.waitFor(() =>
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" }),
		);
		expect(mockFinishSession).toHaveBeenLastCalledWith(
			expect.objectContaining({ bodyWeight: 80, bodyWeightUnit: "lb" }),
		);
	});

	it("starts blank when reopened", async () => {
		const dialog = (open: boolean) => (
			<FinishSessionModal
				session={pullUpSession}
				open={open}
				onOpenChange={vi.fn()}
			/>
		);
		const screen = await render(dialog(true));
		const field = screen.getByRole("textbox", { name: "Body weight" });
		await field.fill("0");
		await screen.getByRole("button", { name: "Finish Workout" }).click();

		await screen.rerender(dialog(false));
		await screen.rerender(dialog(true));

		await expect.element(field).toHaveValue("");
		await expect
			.element(screen.getByText(/Enter a body weight above 0/))
			.not.toBeInTheDocument();
	});
});
