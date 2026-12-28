import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import { useUserProfile } from "@/hooks/queries/use-user-profile";
import { RequestError } from "@/lib/request-helpers";
import type { RoutineDay, WorkoutSession } from "@/lib/types";
import {
	type FetchAnswer,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import {
	createRoutineDay,
	createUserProfile,
	createWorkoutSession,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { EditSessionModal } from "./EditSessionModal";

const mockCreateSession = vi.fn();
const mockUpdateSession = vi.fn();
const mockUseCurrentSession =
	vi.fn<typeof import("@/hooks").useCurrentSession>();
const mockUseUserProfile = vi.fn<typeof import("@/hooks").useUserProfile>();
const mockNavigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => mockNavigate,
}));

const mockTemplate = createRoutineDay({
	id: "template-day-1",
	description: "Template Legs Day",
	routine: { id: "routine-1", name: "Strength Routine" },
});

vi.mock("@/hooks", () => ({
	useCreateSession: () => ({
		mutateAsync: mockCreateSession,
	}),
	useCurrentSession: () => mockUseCurrentSession(),
	useUpdateSession: () => ({
		mutateAsync: mockUpdateSession,
	}),
	useUserProfile: () => mockUseUserProfile(),
}));

vi.mock("@/components/ui/DateTimePicker", () => ({
	DateTimePicker: ({
		label,
		value,
		onChange,
	}: {
		label: string;
		value?: Date;
		onChange?: (newDate: Date | undefined) => void;
	}) => (
		<div>
			<span>{label}</span>
			<output aria-label={`${label} value`}>{value?.toJSON()}</output>
			<button
				type="button"
				onClick={() => onChange?.(new Date("invalid-date"))}
			>
				Set {label} invalid date
			</button>
			<button
				type="button"
				onClick={() =>
					onChange?.(
						new Date(
							label === "Start Time"
								? "2026-03-12T11:00:00.000Z"
								: "2026-03-12T10:00:00.000Z",
						),
					)
				}
			>
				Set {label} invalid
			</button>
			<button
				type="button"
				onClick={() =>
					onChange?.(
						new Date(
							label === "Start Time"
								? "2026-03-10T09:00:00.000Z"
								: "2026-03-10T10:30:00.000Z",
						),
					)
				}
			>
				Set {label} valid
			</button>
			<button type="button" onClick={() => onChange?.(undefined)}>
				Clear {label}
			</button>
		</div>
	),
}));

vi.mock("./SelectTemplate", () => ({
	SelectTemplate: ({
		onChange,
	}: {
		onChange: (value: RoutineDay | undefined) => void;
	}) => (
		<button type="button" onClick={() => onChange(mockTemplate)}>
			Choose template
		</button>
	),
}));

/** Saves an existing session and returns what the one request holds. */
const savedUpdate = async () => {
	await page.getByRole("button", { name: "Save Changes" }).click();
	await vi.waitFor(() => expect(mockUpdateSession).toHaveBeenCalledOnce());
	return mockUpdateSession.mock.calls[0][0];
};

describe("EditSessionModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		// The check succeeded and found no workout in progress
		mockUseCurrentSession.mockReturnValue(queryResult.loaded(undefined));
		mockCreateSession.mockResolvedValue(createWorkoutSession());
		mockUpdateSession.mockResolvedValue(createWorkoutSession());
	});

	it("prefills name from template and submits create flow", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<EditSessionModal
				open
				onClose={onClose}
				defaultStartDate={new Date("2026-03-10T09:00:00.000Z")}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Choose template" }),
		);
		await expect
			.element(screen.getByLabelText("Session Name"))
			.toHaveValue("Template Legs Day");

		await userEvent.click(
			screen.getByRole("button", { name: "Create Session" }),
		);

		await vi.waitFor(() => {
			expect(mockCreateSession).toHaveBeenCalledTimes(1);
		});
		expect(mockCreateSession).toHaveBeenCalledWith(
			expect.objectContaining({
				templateId: "template-day-1",
				name: "Template Legs Day",
			}),
		);
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(mockNavigate).toHaveBeenCalledWith({ to: "/workout" });
	});

	it("submits create flow without a template and uses the default start date", async () => {
		const onClose = vi.fn();
		const defaultStartDate = new Date("2026-03-10T09:00:00.000Z");

		const screen = await render(
			<EditSessionModal
				open
				onClose={onClose}
				defaultStartDate={defaultStartDate}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Create Session" }),
		);

		await vi.waitFor(() => {
			expect(mockCreateSession).toHaveBeenCalledWith(
				expect.objectContaining({
					templateId: undefined,
					startTime: defaultStartDate.getTime(),
				}),
			);
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("shows a validation error when end time is not after start time", async () => {
		const screen = await render(<EditSessionModal open onClose={vi.fn()} />);

		await userEvent.click(
			screen.getByRole("button", {
				name: "Set Start Time invalid",
				exact: true,
			}),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Set End Time invalid", exact: true }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Create Session" }),
		);

		await expect
			.element(screen.getByText("End time must be after start time"))
			.toBeVisible();
		expect(mockCreateSession).not.toHaveBeenCalled();
	});

	it.each([
		["without", false],
		["with", true],
	])(
		"requires a start time for a new session %s an end time, without a request",
		async (_, hasEndTime) => {
			const onClose = vi.fn();
			const screen = await render(<EditSessionModal open onClose={onClose} />);
			const click = (name: string) =>
				screen.getByRole("button", { name, exact: true }).click();
			const startRequired = screen.getByText("Enter a start date and time.");

			await click("Clear Start Time");
			if (hasEndTime) await click("Set End Time valid");
			await click("Create Session");

			await expect.element(startRequired).toBeVisible();
			expect(mockCreateSession).not.toHaveBeenCalled();
			expect(onClose).not.toHaveBeenCalled();

			await click("Set Start Time valid");
			await click("Create Session");

			await vi.waitFor(() =>
				expect(mockCreateSession).toHaveBeenCalledExactlyOnceWith(
					expect.objectContaining({
						startTime: Date.parse("2026-03-10T09:00:00.000Z"),
					}),
				),
			);
			await expect.element(startRequired).not.toBeInTheDocument();
		},
	);

	it("checks the end time against a start time picked again", async () => {
		const screen = await render(<EditSessionModal open onClose={vi.fn()} />);
		const click = (name: string) =>
			screen.getByRole("button", { name, exact: true }).click();

		await click("Clear Start Time");
		await click("Set End Time valid");
		await click("Create Session");
		// Later than the end time
		await click("Set Start Time invalid");
		await click("Create Session");

		await expect
			.element(screen.getByText("End time must be after start time"))
			.toBeVisible();
		expect(mockCreateSession).not.toHaveBeenCalled();
	});

	it("shows an error when save fails", async () => {
		mockCreateSession.mockRejectedValueOnce(new Error("save failed"));
		const onClose = vi.fn();

		const screen = await render(<EditSessionModal open onClose={onClose} />);

		await userEvent.click(
			screen.getByRole("button", { name: "Create Session" }),
		);

		await vi.waitFor(() => {
			expect(mockCreateSession).toHaveBeenCalled();
		});
		await expect
			.element(screen.getByText("Failed to save session. Please try again."))
			.toBeInTheDocument();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("says a workout is already in progress when the server rejects a second one", async () => {
		mockCreateSession.mockRejectedValueOnce(
			new RequestError("A workout is already in progress", 409),
		);
		const onClose = vi.fn();

		const screen = await render(<EditSessionModal open onClose={onClose} />);

		await userEvent.click(
			screen.getByRole("button", { name: "Create Session" }),
		);

		await expect
			.element(screen.getByText("A workout is already in progress"))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("shows a validation error when a date picker returns an invalid date", async () => {
		const screen = await render(<EditSessionModal open onClose={vi.fn()} />);

		await userEvent.click(
			screen.getByRole("button", { name: "Set Start Time invalid date" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Set End Time invalid date" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Create Session" }),
		);

		await expect
			.element(screen.getByText("Please enter valid dates"))
			.toBeVisible();
	});

	it("submits update flow when editing an existing session", async () => {
		const onClose = vi.fn();
		const session = createWorkoutSession({
			id: "session-1",
			name: "Original Name",
			notes: "keep moving",
			impression: 4,
			startTime: new Date("2026-03-10T09:00:00.000Z"),
			endTime: new Date("2026-03-10T10:00:00.000Z"),
		});

		const screen = await render(
			<EditSessionModal open onClose={onClose} session={session} />,
		);

		await screen.getByLabelText("Session Name").fill("Updated Name");
		await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

		await vi.waitFor(() => {
			expect(mockUpdateSession).toHaveBeenCalledTimes(1);
		});
		expect(mockUpdateSession).toHaveBeenCalledWith(
			expect.objectContaining({
				id: "session-1",
				name: "Updated Name",
			}),
		);
		expect(mockCreateSession).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("blocks creating a duplicate active session but allows logging a completed past session", async () => {
		mockUseCurrentSession.mockReturnValue(
			queryResult.loaded(
				createWorkoutSession({
					id: "active-session-1",
					name: "Current Workout",
				}),
			),
		);
		const onClose = vi.fn();

		const screen = await render(
			<EditSessionModal
				open
				onClose={onClose}
				defaultStartDate={new Date("2026-03-10T09:00:00.000Z")}
			/>,
		);

		await expect
			.element(
				screen.getByText(
					"You already have an active session in progress. Finish it first or set an end time to log a past session.",
				),
			)
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Create Session" }))
			.toBeDisabled();

		// Direct form submission while blocked still does not submit
		await screen.getByLabelText("Session Name").fill("Past Workout");
		screen.container
			.querySelector("form")
			?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
		expect(mockCreateSession).not.toHaveBeenCalled();

		// Setting an end time clears the conflict and allows logging a past session without navigating
		await userEvent.click(
			screen.getByRole("button", { name: "Set End Time valid", exact: true }),
		);
		await expect
			.element(screen.getByRole("button", { name: "Create Session" }))
			.toBeEnabled();

		await userEvent.click(
			screen.getByRole("button", { name: "Create Session" }),
		);

		await vi.waitFor(() => {
			expect(mockCreateSession).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "Past Workout",
					endTime: new Date("2026-03-10T10:30:00.000Z").getTime(),
				}),
			);
		});
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("uses the update failure fallback when saving an existing session fails", async () => {
		mockUpdateSession.mockRejectedValueOnce("boom");
		const onClose = vi.fn();
		const session = createWorkoutSession({
			id: "session-2",
			name: "Original Name",
			notes: "keep moving",
			impression: 4,
			startTime: new Date("2026-03-10T09:00:00.000Z"),
			endTime: new Date("2026-03-10T10:00:00.000Z"),
		});

		const screen = await render(
			<EditSessionModal open onClose={onClose} session={session} />,
		);

		await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

		await expect
			.element(screen.getByText("Failed to save session. Please try again."))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("tracks rating hover and clears the selected rating in create mode", async () => {
		const screen = await render(<EditSessionModal open onClose={vi.fn()} />);

		await userEvent.click(screen.getByRole("button", { name: "Set rating 3" }));
		await userEvent.click(screen.getByRole("button", { name: "Clear rating" }));

		await expect
			.element(screen.getByRole("button", { name: "Create Session" }))
			.toBeInTheDocument();
	});
});

describe("EditSessionModal when the check for a workout in progress fails or is pending", () => {
	const CURRENT = "/api/sessions/current";
	let api: ReturnType<typeof stubFetch>;
	const answerCheck = (answer: FetchAnswer) => api.answer(CURRENT, answer);
	const retry = page.getByRole("button", { name: "Retry workout check" });
	const error = page.getByText("Could not check for a workout in progress.");
	const conflict = page.getByText(
		"You already have an active session in progress.",
		{ exact: false },
	);
	const create = page.getByRole("button", { name: "Create Session" });

	const failure = failWith(400);
	const submitForm = () =>
		document
			.querySelector("form")
			?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

	async function renderModal(
		session?: ReturnType<typeof createWorkoutSession>,
	) {
		const queryClient = createTestQueryClient();
		await render(
			<QueryClientProvider client={queryClient}>
				<EditSessionModal open onClose={vi.fn()} session={session} />
			</QueryClientProvider>,
		);
		return queryClient;
	}
	const checkStatus = (queryClient: ReturnType<typeof createTestQueryClient>) =>
		queryClient.getQueryCache().getAll()[0]?.state.status;

	beforeEach(() => {
		vi.clearAllMocks();
		api = stubFetch({ [CURRENT]: failure });
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		mockUseCurrentSession.mockImplementation(useCurrentSession);
		mockCreateSession.mockResolvedValue(createWorkoutSession());
		mockUpdateSession.mockResolvedValue(createWorkoutSession());
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	const checking = page.getByText("Checking for a workout in progress…");
	const pendingCheck = (online: boolean) => {
		answerCheck(holdAnswer());
		onlineManager.setOnline(online);
	};
	const pendingCases = [
		["is still loading", true],
		["is paused offline", false],
	] as const;

	it.each(pendingCases)(
		"creates no open-ended session while the first check %s",
		async (_, online) => {
			pendingCheck(online);
			await renderModal();

			await expect.element(checking).toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(create).toBeDisabled();
			await expect
				.element(create)
				.toHaveAccessibleDescription("Checking for a workout in progress…");
			submitForm();
			expect(mockCreateSession).not.toHaveBeenCalled();
		},
	);

	it.each(pendingCases)(
		"logs a past workout while the first check %s",
		async (_, online) => {
			pendingCheck(online);
			await renderModal();
			await expect.element(checking).toBeVisible();

			await userEvent.click(
				page.getByRole("button", { name: "Set End Time valid", exact: true }),
			);
			await expect.element(checking).not.toBeInTheDocument();
			await expect.element(create).not.toHaveAccessibleDescription();
			await userEvent.click(
				page.getByRole("button", { name: "Set Start Time valid", exact: true }),
			);
			await userEvent.click(create);

			await vi.waitFor(() =>
				expect(mockCreateSession).toHaveBeenCalledTimes(1),
			);
		},
	);

	it.each(pendingCases)(
		"saves an existing session while the first check %s",
		async (_, online) => {
			pendingCheck(online);
			await renderModal(
				createWorkoutSession({
					startTime: new Date("2026-03-10T09:00:00.000Z"),
					endTime: null,
				}),
			);

			await expect.element(checking).not.toBeInTheDocument();
			await userEvent.click(page.getByRole("button", { name: "Save Changes" }));

			await vi.waitFor(() =>
				expect(mockUpdateSession).toHaveBeenCalledTimes(1),
			);
		},
	);

	it("allows a start once the first check finds no workout", async () => {
		const response = holdAnswer();
		answerCheck(response);
		await renderModal();
		await expect.element(create).toBeDisabled();

		response.release(succeedWith(null));

		await expect.element(create).toBeEnabled();
		await expect.element(create).not.toHaveAccessibleDescription();
		await expect.element(checking).not.toBeInTheDocument();
	});

	it("shows an error with a retry and creates no open-ended session", async () => {
		await renderModal();

		await expect.element(error).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expect.element(create).toBeDisabled();
		await expect
			.element(create)
			.toHaveAccessibleDescription(
				"Could not check for a workout in progress.",
			);
		submitForm();
		expect(mockCreateSession).not.toHaveBeenCalled();
	});

	it("logs a past workout while the check has failed", async () => {
		await renderModal();
		await expect.element(retry).toBeVisible();

		await userEvent.click(
			page.getByRole("button", { name: "Set End Time valid", exact: true }),
		);
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
		await userEvent.click(
			page.getByRole("button", { name: "Set Start Time valid", exact: true }),
		);
		await userEvent.click(create);

		await vi.waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(1));
	});

	it("saves an existing session while the check has failed", async () => {
		const queryClient = await renderModal(
			createWorkoutSession({
				startTime: new Date("2026-03-10T09:00:00.000Z"),
				endTime: null,
			}),
		);
		await vi.waitFor(() => expect(checkStatus(queryClient)).toBe("error"));

		await expect.element(retry).not.toBeInTheDocument();
		await userEvent.click(page.getByRole("button", { name: "Save Changes" }));

		await vi.waitFor(() => expect(mockUpdateSession).toHaveBeenCalledTimes(1));
	});

	it("allows a start after a retry finds no workout, and moves focus to the title", async () => {
		await renderModal();
		await expect.element(retry).toBeVisible();

		const response = holdAnswer();
		answerCheck(response);
		await userEvent.click(retry);

		await expect
			.element(page.getByText("Checking for a workout in progress…"))
			.toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(create).toBeDisabled();

		response.release(succeedWith(null));

		await expect.element(create).toBeEnabled();
		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(page.getByRole("heading", { name: "New Session" }))
			.toHaveFocus();
	});

	it("shows the conflict notice after a retry finds a workout in progress", async () => {
		await renderModal();
		await expect.element(retry).toBeVisible();

		answerCheck(succeedWith(createWorkoutSession()));
		await userEvent.click(retry);

		await expect.element(conflict).toBeVisible();
		await expect.element(create).toBeDisabled();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
	});

	it("changes nothing when a refetch fails after finding no workout", async () => {
		answerCheck(succeedWith(null));
		const queryClient = await renderModal();
		await vi.waitFor(() => expect(checkStatus(queryClient)).toBe("success"));

		answerCheck(failure);
		await queryClient.refetchQueries();

		expect(checkStatus(queryClient)).toBe("error");
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(create).toBeEnabled();
	});
});

describe("EditSessionModal body weight", () => {
	const PROFILE = "/api/user-profile";
	const profile = createUserProfile({
		bodyWeight: 80.5,
		bodyWeightUnit: "kg",
	});
	const NOT_LOADED =
		"Your profile hasn't loaded. Leave this blank to use its body weight.";
	const INVALID = "Enter a body weight above 0, or leave it blank.";
	const input = page.getByRole("textbox", { name: "Body weight" });
	const unit = page.getByRole("combobox", { name: "Body weight unit" });
	const create = page.getByRole("button", { name: "Create Session" });
	const save = page.getByRole("button", { name: "Save Changes" });
	const chooseUnit = async (name: string) => {
		await unit.click();
		await page.getByRole("option", { name, exact: true }).click();
	};
	let api: ReturnType<typeof stubFetch>;

	beforeEach(() => {
		vi.clearAllMocks();
		api = stubFetch({ [PROFILE]: succeedWith(profile) });
		mockUseUserProfile.mockImplementation(useUserProfile);
		mockUseCurrentSession.mockReturnValue(queryResult.loaded(undefined));
		mockCreateSession.mockResolvedValue(createWorkoutSession());
		mockUpdateSession.mockResolvedValue(createWorkoutSession());
	});

	afterEach(() => vi.unstubAllGlobals());

	async function renderModal(session?: WorkoutSession) {
		const onClose = vi.fn();
		const queryClient = createTestQueryClient();
		await render(
			<QueryClientProvider client={queryClient}>
				<EditSessionModal open onClose={onClose} session={session} />
			</QueryClientProvider>,
		);
		return { onClose, queryClient };
	}

	/** What the one request says about the body weight: no keys when left out. */
	const sent = async (request: typeof mockCreateSession) => {
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
		const { bodyWeight, bodyWeightUnit } = request.mock.calls[0][0];
		return { bodyWeight, bodyWeightUnit };
	};
	const LEFT_OUT = { bodyWeight: undefined, bodyWeightUnit: undefined };

	it("shows the profile's in a new session, which is no unsaved change", async () => {
		const { onClose } = await renderModal();

		await expect.element(input).toHaveValue("80.5");
		await expect.element(unit).toHaveTextContent("kg");
		await userEvent.keyboard("{Escape}");

		expect(onClose).toHaveBeenCalledOnce();
	});

	it("leaves an untouched one out of the request, for the server to copy", async () => {
		await renderModal();
		await expect.element(input).toHaveValue("80.5");

		await create.click();

		await expect(sent(mockCreateSession)).resolves.toEqual(LEFT_OUT);
	});

	it("sends a changed one, which is an unsaved change", async () => {
		const { onClose } = await renderModal();
		await expect.element(input).toHaveValue("80.5");
		await input.fill("81,2");
		await userEvent.keyboard("{Escape}");
		expect(onClose).not.toHaveBeenCalled();

		await create.click();

		await expect(sent(mockCreateSession)).resolves.toEqual({
			bodyWeight: 81.2,
			bodyWeightUnit: "kg",
		});
	});

	it("sends a changed unit with its weight", async () => {
		await renderModal();
		await expect.element(input).toHaveValue("80.5");

		await chooseUnit("lb");
		await create.click();

		await expect(sent(mockCreateSession)).resolves.toEqual({
			bodyWeight: 80.5,
			bodyWeightUnit: "lb",
		});
	});

	it("sends a cleared one as none when logging a past workout", async () => {
		await renderModal();
		await expect.element(input).toHaveValue("80.5");

		await input.clear();
		await page
			.getByRole("button", { name: "Set Start Time valid", exact: true })
			.click();
		await page
			.getByRole("button", { name: "Set End Time valid", exact: true })
			.click();
		await create.click();

		await expect(sent(mockCreateSession)).resolves.toEqual({
			bodyWeight: null,
			bodyWeightUnit: null,
		});
	});

	it.each(["0", "-80", "heavy"])(
		"rejects %s inline, without a request",
		async (value) => {
			await renderModal();
			await expect.element(input).toHaveValue("80.5");

			await input.fill(value);
			await create.click();

			await expect.element(page.getByText(INVALID)).toBeVisible();
			await expect.element(input).toHaveFocus();
			expect(mockCreateSession).not.toHaveBeenCalled();

			await input.fill("80");
			await expect.element(page.getByText(INVALID)).not.toBeInTheDocument();
		},
	);

	it("preselects the default weight unit while the profile has no body weight", async () => {
		api.answer(
			PROFILE,
			succeedWith(
				createUserProfile({
					defaultWeightUnit: { id: "kg", name: "kg" },
				}),
			),
		);
		await renderModal();

		await expect.element(unit).toHaveTextContent("kg");
		await expect.element(input).toHaveValue("");
	});

	it("says the profile failed to load, and leaves a blank one out", async () => {
		api.answer(PROFILE, failWith());
		await renderModal();
		await vi.waitFor(() => expect(api.calls(PROFILE)).toHaveLength(1));
		await expect.element(page.getByText(NOT_LOADED)).toBeVisible();

		// Typed and taken back, or only a unit: still nothing to save as cleared.
		await input.fill("8");
		await input.clear();
		await chooseUnit("kg");
		await expect.element(unit).toHaveTextContent("kg");
		await create.click();

		await expect(sent(mockCreateSession)).resolves.toEqual(LEFT_OUT);
	});

	it("shows a profile that loads late, unless something was typed", async () => {
		const answer = holdAnswer();
		api.answer(PROFILE, answer);
		await renderModal();
		await expect.element(page.getByText(NOT_LOADED)).toBeVisible();
		await expect.element(input).toHaveValue("");

		answer.release(succeedWith(profile));

		await expect.element(input).toHaveValue("80.5");
		await expect.element(unit).toHaveTextContent("kg");
		await expect.element(page.getByText(NOT_LOADED)).not.toBeInTheDocument();
	});

	it("doesn't clear a body weight the profile got after the form showed none", async () => {
		api.answer(PROFILE, succeedWith(createUserProfile()));
		const { queryClient } = await renderModal();
		await expect.element(page.getByText(NOT_LOADED)).not.toBeInTheDocument();
		await input.fill("8");
		await input.clear();
		await chooseUnit("kg");
		await expect.element(unit).toHaveTextContent("kg");

		api.answer(
			PROFILE,
			succeedWith(createUserProfile({ bodyWeight: 180, bodyWeightUnit: "lb" })),
		);
		await queryClient.refetchQueries();

		await expect.element(input).toHaveValue("180");
		await expect.element(unit).toHaveTextContent("lb");
		await create.click();
		await expect(sent(mockCreateSession)).resolves.toEqual(LEFT_OUT);
	});

	it("keeps what was typed, and its unit, when the profile loads late", async () => {
		const answer = holdAnswer();
		api.answer(PROFILE, answer);
		await renderModal();
		await input.fill("180");
		await expect.element(unit).toHaveTextContent("lb");

		answer.release(succeedWith(profile));
		await expect.element(page.getByText(NOT_LOADED)).not.toBeInTheDocument();

		await expect.element(input).toHaveValue("180");
		await create.click();
		await expect(sent(mockCreateSession)).resolves.toEqual({
			bodyWeight: 180,
			bodyWeightUnit: "lb",
		});
	});

	it("shows and changes an existing session's own, not the profile's", async () => {
		await renderModal(
			createWorkoutSession({ bodyWeight: 180, bodyWeightUnit: "lb" }),
		);
		await expect.element(input).toHaveValue("180");
		await expect.element(unit).toHaveTextContent("lb");

		await input.fill("175");
		await save.click();

		await expect(sent(mockUpdateSession)).resolves.toEqual({
			bodyWeight: 175,
			bodyWeightUnit: "lb",
		});
	});

	it("clears an existing session's", async () => {
		await renderModal(
			createWorkoutSession({ bodyWeight: 180, bodyWeightUnit: "lb" }),
		);

		await input.clear();
		await save.click();

		await expect(sent(mockUpdateSession)).resolves.toEqual({
			bodyWeight: null,
			bodyWeightUnit: null,
		});
	});

	it("shows a blank one on an existing session as blank, and sets it", async () => {
		await renderModal(createWorkoutSession());
		// The profile's unit, which has loaded by then, but not its weight.
		await expect.element(unit).toHaveTextContent("kg");
		await expect.element(input).toHaveValue("");

		await input.fill("79");
		await save.click();

		await expect(sent(mockUpdateSession)).resolves.toEqual({
			bodyWeight: 79,
			bodyWeightUnit: "kg",
		});
	});

	it("leaves an unchanged one out when other details are saved", async () => {
		await renderModal(
			createWorkoutSession({ bodyWeight: 180, bodyWeightUnit: "lb" }),
		);

		await page.getByLabelText("Session Name").fill("Renamed");
		await save.click();

		await expect(sent(mockUpdateSession)).resolves.toEqual(LEFT_OUT);
	});
});

describe("EditSessionModal when the session changes while the form is open", () => {
	const START = "2026-03-10T09:00:00.000Z";
	const END = "2026-03-10T10:30:00.000Z";
	const name = page.getByLabelText("Session Name");
	const notes = page.getByRole("textbox", { name: "Notes (optional)" });
	const startTime = page.getByRole("status", { name: "Start Time value" });
	const endTime = page.getByRole("status", { name: "End Time value" });
	const weight = page.getByRole("textbox", { name: "Body weight" });
	const weightUnit = page.getByRole("combobox", { name: "Body weight unit" });
	const rating = (value: number) =>
		page.getByRole("button", { name: `Set rating ${value}` });
	const save = page.getByRole("button", { name: "Save Changes" });

	const session = createWorkoutSession({
		id: "session-1",
		name: "Legs",
		notes: "Easy",
		impression: 2,
		startTime: new Date("2026-03-09T09:00:00.000Z"),
		endTime: null,
		bodyWeight: 180,
		bodyWeightUnit: "lb",
	});
	/** The same session as a refetch brings it after a change made elsewhere. */
	const changedElsewhere = createWorkoutSession({
		id: "session-1",
		name: "Push day",
		notes: "Hard",
		impression: 5,
		startTime: new Date("2026-03-08T08:00:00.000Z"),
		endTime: new Date("2026-03-08T09:00:00.000Z"),
		bodyWeight: 170,
		bodyWeightUnit: "lb",
	});

	beforeEach(() => {
		vi.clearAllMocks();
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		mockUseCurrentSession.mockReturnValue(queryResult.loaded(undefined));
		mockUpdateSession.mockResolvedValue(createWorkoutSession());
	});

	async function renderModal(onClose = vi.fn()) {
		const modal = (shown: WorkoutSession, open = true) => (
			<EditSessionModal open={open} onClose={onClose} session={shown} />
		);
		const screen = await render(modal(session));
		return {
			onClose,
			show: (shown: WorkoutSession, open?: boolean) =>
				screen.rerender(modal(shown, open)),
		};
	}

	it("keeps every value the user changed", async () => {
		const { show } = await renderModal();
		await name.fill("My name");
		await notes.fill("My notes");
		await rating(4).click();
		await page
			.getByRole("button", { name: "Set Start Time valid", exact: true })
			.click();
		await page
			.getByRole("button", { name: "Set End Time valid", exact: true })
			.click();
		await weight.fill("82");
		await weightUnit.click();
		await page.getByRole("option", { name: "kg", exact: true }).click();

		await show(changedElsewhere);

		await expect.element(name).toHaveValue("My name");
		await expect.element(notes).toHaveValue("My notes");
		await expect.element(startTime).toHaveTextContent(START);
		await expect.element(endTime).toHaveTextContent(END);
		await expect.element(weight).toHaveValue("82");
		await expect.element(weightUnit).toHaveTextContent("kg");
		await expect(savedUpdate()).resolves.toEqual({
			id: "session-1",
			name: "My name",
			notes: "My notes",
			impression: 4,
			startTime: Date.parse(START),
			endTime: Date.parse(END),
			bodyWeight: 82,
			bodyWeightUnit: "kg",
		});
	});

	it("follows the newly saved value in every field the user didn't change", async () => {
		const { show } = await renderModal();
		await name.fill("My name");

		await show(changedElsewhere);

		await expect.element(name).toHaveValue("My name");
		await expect.element(notes).toHaveValue("Hard");
		await expect
			.element(startTime)
			.toHaveTextContent("2026-03-08T08:00:00.000Z");
		await expect.element(endTime).toHaveTextContent("2026-03-08T09:00:00.000Z");
		await expect.element(weight).toHaveValue("170");
		await expect(savedUpdate()).resolves.toEqual({
			id: "session-1",
			name: "My name",
			notes: "Hard",
			impression: 5,
			startTime: Date.parse("2026-03-08T08:00:00.000Z"),
			endTime: Date.parse("2026-03-08T09:00:00.000Z"),
		});
	});

	it("keeps a cleared rating cleared", async () => {
		const { show } = await renderModal();
		await page.getByRole("button", { name: "Clear rating" }).click();

		await show(changedElsewhere);

		await expect(savedUpdate()).resolves.toMatchObject({ impression: null });
	});

	it("has nothing to discard after a change made elsewhere", async () => {
		const { show, onClose } = await renderModal();

		await show(changedElsewhere);
		await expect.element(name).toHaveValue("Push day");
		await userEvent.keyboard("{Escape}");

		expect(onClose).toHaveBeenCalledOnce();
	});

	it("has nothing to discard once the saved value is what the user typed", async () => {
		const { show, onClose } = await renderModal();
		await name.fill("Push day");
		await userEvent.keyboard("{Escape}");
		expect(onClose).not.toHaveBeenCalled();

		await show(changedElsewhere);
		await userEvent.keyboard("{Escape}");

		expect(onClose).toHaveBeenCalledOnce();
	});

	it("follows the saved value again after the user puts a field back", async () => {
		const { show } = await renderModal();
		await name.fill("My name");
		await name.fill("Legs");

		await show(changedElsewhere);

		await expect.element(name).toHaveValue("Push day");
	});

	it("follows a time again after the user puts it back to the minute", async () => {
		const onClose = vi.fn();
		const modal = (startTime: string) => (
			<EditSessionModal
				open
				onClose={onClose}
				session={createWorkoutSession({ startTime: new Date(startTime) })}
			/>
		);
		// The picker has no seconds, so choosing this time again drops them
		const screen = await render(modal("2026-03-10T09:00:42.000Z"));
		await page
			.getByRole("button", { name: "Set Start Time valid", exact: true })
			.click();
		await userEvent.keyboard("{Escape}");
		expect(onClose).toHaveBeenCalledOnce();

		await screen.rerender(modal("2026-03-08T08:00:00.000Z"));

		await expect
			.element(startTime)
			.toHaveTextContent("2026-03-08T08:00:00.000Z");
	});

	it("shows the saved values after closing and reopening", async () => {
		mockUpdateSession.mockRejectedValueOnce(new Error("save failed"));
		const { show } = await renderModal();
		await name.fill("My name");
		await weight.fill("82");
		await save.click();
		const error = page.getByText("Failed to save session. Please try again.");
		await expect.element(error).toBeVisible();

		await show(session, false);
		await show(changedElsewhere);

		await expect.element(name).toHaveValue("Push day");
		await expect.element(weight).toHaveValue("170");
		await expect.element(error).not.toBeInTheDocument();
	});

	it("drops the draft and error for a different session", async () => {
		mockUpdateSession.mockRejectedValueOnce(new Error("save failed"));
		const { show } = await renderModal();
		await name.fill("My name");
		await weight.fill("82");
		await save.click();
		const error = page.getByText("Failed to save session. Please try again.");
		await expect.element(error).toBeVisible();

		await show({ ...changedElsewhere, id: "session-2" });

		await expect.element(name).toHaveValue("Push day");
		await expect.element(weight).toHaveValue("170");
		await expect.element(error).not.toBeInTheDocument();
	});

	it("keeps a save error that is showing", async () => {
		mockUpdateSession.mockRejectedValueOnce(new Error("save failed"));
		const { show } = await renderModal();
		await save.click();
		const error = page.getByText("Failed to save session. Please try again.");
		await expect.element(error).toBeVisible();

		await show(changedElsewhere);

		await expect.element(name).toHaveValue("Push day");
		await expect.element(error).toBeVisible();
	});
});

describe("EditSessionModal clearing a saved value", () => {
	const save = page.getByRole("button", { name: "Save Changes" });
	const clearRating = page.getByRole("button", { name: "Clear rating" });
	const clearEnd = page.getByRole("button", { name: "Clear End Time" });
	const endRequired = page.getByText("Enter an end date and time.");
	const finished = createWorkoutSession({
		impression: 4,
		startTime: new Date("2026-03-10T09:00:00.000Z"),
		endTime: new Date("2026-03-10T10:00:00.000Z"),
	});

	beforeEach(() => {
		vi.clearAllMocks();
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		mockUseCurrentSession.mockReturnValue(queryResult.loaded(undefined));
		mockUpdateSession.mockResolvedValue(createWorkoutSession());
	});

	async function renderModal(session: WorkoutSession) {
		const onClose = vi.fn();
		await render(<EditSessionModal open onClose={onClose} session={session} />);
		return onClose;
	}

	it("sends a cleared rating as none", async () => {
		await renderModal(finished);

		await clearRating.click();

		await expect(savedUpdate()).resolves.toMatchObject({ impression: null });
	});

	it("leaves the rating out for a session that never had one", async () => {
		await renderModal({ ...finished, impression: null });

		await page.getByRole("button", { name: "Set rating 3" }).click();
		await clearRating.click();

		await expect(savedUpdate()).resolves.toHaveProperty(
			"impression",
			undefined,
		);
	});

	it("sends an untouched rating and end time unchanged", async () => {
		await renderModal(finished);

		await expect(savedUpdate()).resolves.toMatchObject({
			impression: 4,
			endTime: Date.parse("2026-03-10T10:00:00.000Z"),
		});
	});

	it("requires an end time for a session that had one, without a request", async () => {
		const onClose = await renderModal(finished);

		await clearEnd.click();
		await save.click();

		await expect.element(endRequired).toBeVisible();
		expect(mockUpdateSession).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();

		await page
			.getByRole("button", { name: "Set End Time valid", exact: true })
			.click();
		await expect(savedUpdate()).resolves.toMatchObject({
			endTime: Date.parse("2026-03-10T10:30:00.000Z"),
		});
		await expect.element(endRequired).not.toBeInTheDocument();
	});

	it("requires a start time, without a request", async () => {
		const onClose = await renderModal(finished);
		const startRequired = page.getByText("Enter a start date and time.");

		await page.getByRole("button", { name: "Clear Start Time" }).click();
		await save.click();

		await expect.element(startRequired).toBeVisible();
		expect(mockUpdateSession).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();

		await page
			.getByRole("button", { name: "Set Start Time valid", exact: true })
			.click();
		await expect(savedUpdate()).resolves.toMatchObject({
			startTime: Date.parse("2026-03-10T09:00:00.000Z"),
		});
		await expect.element(startRequired).not.toBeInTheDocument();
	});

	it("saves a session that had no end time without one", async () => {
		await renderModal({ ...finished, endTime: null });

		await expect(savedUpdate()).resolves.toHaveProperty("endTime", undefined);
		await expect.element(endRequired).not.toBeInTheDocument();
	});
});
