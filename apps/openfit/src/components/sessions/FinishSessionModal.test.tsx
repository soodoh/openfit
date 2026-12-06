import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	clearRestTimerState,
	loadRestTimerState,
	saveRestTimerState,
} from "@/lib/rest-timer-storage";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { WorkoutSessionWithData } from "@/lib/types";
import {
	FinishSessionModal,
	formatElapsedDuration,
	formatSessionVolume,
} from "./FinishSessionModal";

const mockNavigate = vi.fn();
const mockUpdateSession = vi.fn();
const mockSyncTemplate = vi.fn();
const mockSaveAsRoutine = vi.fn();

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => mockNavigate,
}));

vi.mock("@/hooks", () => ({
	useUpdateSession: () => ({
		mutateAsync: mockUpdateSession,
		isPending: false,
	}),
	useSyncSessionToTemplate: () => ({
		mutateAsync: mockSyncTemplate,
		isPending: false,
	}),
	useSaveSessionAsRoutine: () => ({
		mutateAsync: mockSaveAsRoutine,
		isPending: false,
	}),
}));

const baseSession: WorkoutSessionWithData = {
	id: "session-1",
	userId: "user-1",
	name: "Upper Push",
	notes: "Felt strong",
	impression: 4,
	startTime: new Date("2026-04-10T10:00:00.000Z"),
	endTime: null,
	templateId: null,
	createdAt: new Date("2026-04-10T10:00:00.000Z"),
	updatedAt: new Date("2026-04-10T10:00:00.000Z"),
	setGroups: [
		{
			id: "group-1",
			userId: "user-1",
			routineDayId: null,
			sessionId: "session-1",
			type: "NORMAL",
			order: 0,
			comment: null,
			sets: [
				{
					id: "set-1",
					userId: "user-1",
					setGroupId: "group-1",
					exerciseId: "ex-1",
					type: "NORMAL",
					order: 0,
					reps: 10,
					repetitionUnitId: "rep-1",
					weight: 135,
					weightUnitId: "lb-1",
					restTime: 90,
					completed: true,
					exercise: { id: "ex-1", name: "Bench Press", imageUrl: null },
					repetitionUnit: { id: "rep-1", name: "Reps" },
					weightUnit: { id: "lb-1", name: "lbs" },
				},
				{
					id: "set-2",
					userId: "user-1",
					setGroupId: "group-1",
					exerciseId: "ex-1",
					type: "NORMAL",
					order: 1,
					reps: 8,
					repetitionUnitId: "rep-1",
					weight: 155,
					weightUnitId: "lb-1",
					restTime: 90,
					completed: false,
					exercise: { id: "ex-1", name: "Bench Press", imageUrl: null },
					repetitionUnit: { id: "rep-1", name: "Reps" },
					weightUnit: { id: "lb-1", name: "lbs" },
				},
			],
		},
	],
};

describe("finish-session-modal helpers", () => {
	it("formats elapsed durations cleanly for minutes, hours, and negative diffs", () => {
		const start = new Date("2026-04-10T10:00:00.000Z");
		expect(formatElapsedDuration(start, start.getTime() + 45 * 60_000)).toBe(
			"45 min",
		);
		expect(formatElapsedDuration(start, start.getTime() + 95 * 60_000)).toBe(
			"1h 35m",
		);
		expect(formatElapsedDuration(start, start.getTime() - 5_000)).toBe("0 min");
	});

	it("formats total lifted volume grouped by weight unit and skips incomplete or unweighted sets", () => {
		expect(formatSessionVolume(baseSession)).toBe("1,350 lbs");

		const emptySession: WorkoutSessionWithData = {
			...baseSession,
			setGroups: [],
		};
		expect(formatSessionVolume(emptySession)).toBe("—");

		const mixedUnitSession: WorkoutSessionWithData = {
			...baseSession,
			setGroups: [
				{
					...baseSession.setGroups[0],
					sets: [
						baseSession.setGroups[0].sets[0],
						{
							...baseSession.setGroups[0].sets[0],
							id: "set-kg",
							reps: 5,
							weight: 60,
							weightUnit: { id: "kg-1", name: "kg" },
						},
						{
							...baseSession.setGroups[0].sets[0],
							id: "set-no-unit",
							reps: 10,
							weight: 20,
							weightUnit: null,
						},
						{
							...baseSession.setGroups[0].sets[0],
							id: "set-zero-weight",
							reps: 12,
							weight: 0,
						},
					],
				},
			],
		};
		expect(formatSessionVolume(mixedUnitSession)).toBe(
			"1,350 lbs · 300 kg · 200",
		);
	});
});

describe("FinishSessionModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		clearRestTimerState(baseSession.id);
		mockUpdateSession.mockResolvedValue({});
		mockSyncTemplate.mockResolvedValue({
			success: true,
			routineDayId: "day-1",
		});
		mockSaveAsRoutine.mockResolvedValue({
			success: true,
			routineId: "routine-1",
			routineDayId: "day-1",
		});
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

		await expect.element(screen.getByText("1 / 2")).toBeInTheDocument();
		await expect.element(screen.getByText("1,350 lbs")).toBeInTheDocument();

		const star5 = screen.getByRole("button", { name: "Set rating 5" });
		await userEvent.hover(star5);
		await userEvent.unhover(star5);
		await userEvent.click(star5);

		await userEvent.click(screen.getByRole("button", { name: "Clear rating" }));
		await userEvent.click(screen.getByRole("button", { name: "Keep logging" }));

		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(mockUpdateSession).not.toHaveBeenCalled();
	});

	it("shows template sync option unchecked by default and syncs when checked", async () => {
		const onOpenChange = vi.fn();
		saveRestTimerState(baseSession.id, {
			endTimeMs: Date.now() + 60_000,
			totalSeconds: 60,
			muted: false,
		});

		const sessionWithTemplate: WorkoutSessionWithData = {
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
			expect(mockUpdateSession).toHaveBeenCalledTimes(1);
			expect(mockSyncTemplate).toHaveBeenCalledWith("session-1");
		});

		const [updatePayload] = mockUpdateSession.mock.calls[0];
		expect(updatePayload).toMatchObject({
			id: "session-1",
			notes: "Great progression",
			impression: 5,
		});
		expect(typeof updatePayload.endTime).toBe("number");
		expect(loadRestTimerState(baseSession.id)).toBeNull();
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" });
		expect(getToastsSnapshot()).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					title: "Routine template updated",
					variant: "success",
				}),
			]),
		);
	});

	it("shows error toast and still finishes when template sync fails", async () => {
		const onOpenChange = vi.fn();
		mockSyncTemplate.mockRejectedValueOnce(new Error("Template locked"));

		const screen = await render(
			<FinishSessionModal
				session={{ ...baseSession, templateId: "day-1" }}
				open
				onOpenChange={onOpenChange}
			/>,
		);

		await userEvent.click(
			screen.getByRole("checkbox", {
				name: "Update routine template with changes",
			}),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Finish Workout" }),
		);

		await vi.waitFor(() => {
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" });
		});

		expect(getToastsSnapshot()).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					title: "Routine sync failed",
					description: "Template locked",
					variant: "destructive",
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
			expect(mockSaveAsRoutine).toHaveBeenCalledWith({
				sessionId: "session-1",
				routineName: "My Custom Push",
				dayDescription: "Upper Push",
			});
		});

		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" });
		expect(getToastsSnapshot()).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					title: "Saved as new routine",
					variant: "success",
				}),
			]),
		);
	});

	it("shows error toast and still navigates when saving as routine fails", async () => {
		const onOpenChange = vi.fn();
		mockSaveAsRoutine.mockRejectedValueOnce(new Error("Save failed"));

		const screen = await render(
			<FinishSessionModal
				session={{ ...baseSession, name: "" }}
				open
				onOpenChange={onOpenChange}
			/>,
		);

		await userEvent.click(
			screen.getByRole("checkbox", { name: "Save as a new routine" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Finish Workout" }),
		);

		await vi.waitFor(() => {
			expect(mockSaveAsRoutine).toHaveBeenCalledWith({
				sessionId: "session-1",
			});
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" });
		});

		expect(getToastsSnapshot()).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					title: "Could not save routine",
					description: "Save failed",
					variant: "destructive",
				}),
			]),
		);
	});

	it("retains notes and offers an inline retry when updating the session fails", async () => {
		const onOpenChange = vi.fn();
		mockUpdateSession.mockRejectedValueOnce(new Error("Network offline"));

		const screen = await render(
			<FinishSessionModal
				session={{ ...baseSession, setGroups: [] }}
				open
				onOpenChange={onOpenChange}
			/>,
		);

		await expect
			.element(screen.getByRole("checkbox", { name: "Save as a new routine" }))
			.not.toBeInTheDocument();

		const notes = screen.getByRole("textbox", { name: "Notes" });
		const finish = screen.getByRole("button", { name: "Finish Workout" });
		await notes.fill("Keep this draft");
		await finish.click();
		await expect
			.element(
				screen.getByText(
					"Failed to finish workout. Try again. Network offline",
				),
			)
			.toBeVisible();
		await expect.element(notes).toHaveValue("Keep this draft");
		expect(getToastsSnapshot()).toEqual([]);
		expect(onOpenChange).not.toHaveBeenCalled();
		expect(mockNavigate).not.toHaveBeenCalled();

		await finish.click();
		await vi.waitFor(() =>
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" }),
		);
	});
});
