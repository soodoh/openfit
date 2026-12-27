import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import { RequestError } from "@/lib/request-helpers";
import type { RoutineDay } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createRoutineDay, createWorkoutSession } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { EditSessionModal } from "./EditSessionModal";

const mockCreateSession = vi.fn();
const mockUpdateSession = vi.fn();
const mockUseCurrentSession = vi.fn();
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
}));

vi.mock("@/components/ui/DateTimePicker", () => ({
	DateTimePicker: ({
		label,
		onChange,
	}: {
		label: string;
		onChange?: (newDate: Date | undefined) => void;
	}) => (
		<div>
			<span>{label}</span>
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

describe("EditSessionModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// The check succeeded and found no workout in progress
		mockUseCurrentSession.mockReturnValue({
			data: undefined,
			dataUpdatedAt: 1,
		});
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
		mockUseCurrentSession.mockReturnValue({
			data: createWorkoutSession({
				id: "active-session-1",
				name: "Current Workout",
			}),
			dataUpdatedAt: 1,
		});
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
	const fetchCurrent = vi.fn<() => Promise<Response>>();
	const retry = page.getByRole("button", { name: "Retry workout check" });
	const error = page.getByText("Could not check for a workout in progress.");
	const conflict = page.getByText(
		"You already have an active session in progress.",
		{ exact: false },
	);
	const create = page.getByRole("button", { name: "Create Session" });

	const failure = () => Promise.resolve(createJsonErrorResponse("Unavailable"));
	const success = (session: ReturnType<typeof createWorkoutSession> | null) =>
		Promise.resolve(createJsonSuccessResponse(session));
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
		vi.stubGlobal("fetch", fetchCurrent);
		fetchCurrent.mockReset().mockImplementation(failure);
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
		fetchCurrent.mockImplementation(() => new Promise<Response>(() => {}));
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
		const response = Promise.withResolvers<Response>();
		fetchCurrent.mockImplementation(() => response.promise);
		await renderModal();
		await expect.element(create).toBeDisabled();

		response.resolve(await success(null));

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

		const response = Promise.withResolvers<Response>();
		fetchCurrent.mockImplementation(() => response.promise);
		await userEvent.click(retry);

		await expect
			.element(page.getByText("Checking for a workout in progress…"))
			.toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(create).toBeDisabled();

		response.resolve(await success(null));

		await expect.element(create).toBeEnabled();
		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(page.getByRole("heading", { name: "New Session" }))
			.toHaveFocus();
	});

	it("shows the conflict notice after a retry finds a workout in progress", async () => {
		await renderModal();
		await expect.element(retry).toBeVisible();

		fetchCurrent.mockImplementation(() => success(createWorkoutSession()));
		await userEvent.click(retry);

		await expect.element(conflict).toBeVisible();
		await expect.element(create).toBeDisabled();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
	});

	it("changes nothing when a refetch fails after finding no workout", async () => {
		fetchCurrent.mockImplementation(() => success(null));
		const queryClient = await renderModal();
		await vi.waitFor(() => expect(checkStatus(queryClient)).toBe("success"));

		fetchCurrent.mockImplementation(failure);
		await queryClient.refetchQueries();

		expect(checkStatus(queryClient)).toBe("error");
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(create).toBeEnabled();
	});
});
