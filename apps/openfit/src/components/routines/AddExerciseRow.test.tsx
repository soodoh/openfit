import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import { createWorkoutSession } from "@/test/fixtures";
import { AddExerciseRow } from "./AddExerciseRow";

const mockCreateSetGroup = vi.fn();

vi.mock("@/components/exercises/AutocompleteExercise", () => ({
	AutocompleteExercise: ({
		value,
		onChange,
	}: {
		value?: { id: string; name: string };
		onChange: (exercise: { id: string; name: string }) => void;
	}) => (
		<div>
			<div>{value?.name ?? "No exercise selected"}</div>
			<button
				type="button"
				onClick={() => onChange({ id: "exercise-1", name: "Bench Press" })}
			>
				Select Exercise
			</button>
		</div>
	),
}));

vi.mock("@/hooks", () => ({
	useCreateSetGroup: () => ({
		mutateAsync: mockCreateSetGroup,
	}),
}));

vi.mock("@/components/ui/Button", () => ({
	Button: ({
		children,
		...props
	}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
		children: ReactNode;
	}) => <button {...props}>{children}</button>,
}));

vi.mock("@/components/ui/Input", () => ({
	Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => (
		<input {...props} />
	),
}));

describe("AddExerciseRow", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockCreateSetGroup.mockResolvedValue(createWorkoutSession());
	});

	it("submits the selected exercise with the configured set count and resets the form", async () => {
		const screen = await render(
			<AddExerciseRow sessionOrDayId="day-1" isSession={false} />,
		);

		await expect
			.element(screen.getByRole("button", { name: "Add exercise" }))
			.toBeDisabled();

		await userEvent.click(
			screen.getByRole("button", { name: "Select Exercise" }),
		);
		await screen.getByPlaceholder("Sets").fill("4");
		await userEvent.click(screen.getByRole("button", { name: "Add exercise" }));

		await vi.waitFor(() => {
			expect(mockCreateSetGroup).toHaveBeenCalledWith({
				sessionId: undefined,
				routineDayId: "day-1",
				type: "NORMAL",
				exerciseId: "exercise-1",
				numSets: 4,
			});
		});

		await expect
			.element(screen.getByText("No exercise selected"))
			.toBeInTheDocument();
		await expect.element(screen.getByPlaceholder("Sets")).toHaveValue(1);
	});

	it("targets the session id when adding an exercise during a workout session", async () => {
		const screen = await render(
			<AddExerciseRow sessionOrDayId="session-1" isSession />,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Select Exercise" }),
		);
		await userEvent.click(screen.getByRole("button", { name: "Add exercise" }));

		await vi.waitFor(() => {
			expect(mockCreateSetGroup).toHaveBeenCalledWith({
				sessionId: "session-1",
				routineDayId: undefined,
				type: "NORMAL",
				exerciseId: "exercise-1",
				numSets: 1,
			});
		});
	});

	it("does not submit when no exercise has been selected", async () => {
		const screen = await render(
			<AddExerciseRow sessionOrDayId="day-1" isSession={false} />,
		);

		// Submit the form directly — clicking Add requires a selected exercise
		const form = screen.container.querySelector("form") as HTMLFormElement;
		form.requestSubmit();

		expect(mockCreateSetGroup).not.toHaveBeenCalled();
	});

	it("shows an error toast and keeps the choices when adding the exercise fails", async () => {
		mockCreateSetGroup.mockRejectedValueOnce(new Error("Server exploded"));
		const screen = await render(
			<AddExerciseRow sessionOrDayId="day-1" isSession={false} />,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Select Exercise" }),
		);
		await screen.getByPlaceholder("Sets").fill("4");
		await userEvent.click(screen.getByRole("button", { name: "Add exercise" }));

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Failed to add exercise",
					description: "Server exploded",
					variant: "destructive",
				}),
			]);
		});
		await expect.element(screen.getByText("Bench Press")).toBeInTheDocument();
		await expect.element(screen.getByPlaceholder("Sets")).toHaveValue(4);
	});

	it("disables Add until the request settles, so a second tap sends nothing", async () => {
		const request = Promise.withResolvers<unknown>();
		mockCreateSetGroup.mockReturnValueOnce(request.promise);
		const screen = await render(
			<AddExerciseRow sessionOrDayId="day-1" isSession={false} />,
		);
		const add = screen.getByRole("button", { name: "Add exercise" });

		await userEvent.click(
			screen.getByRole("button", { name: "Select Exercise" }),
		);
		await userEvent.click(add);

		await expect.element(add).toBeDisabled();
		await userEvent.click(add, { force: true });
		expect(mockCreateSetGroup).toHaveBeenCalledTimes(1);

		request.reject(new Error("Server exploded"));

		await expect.element(add).toBeEnabled();
	});

	it("says the exercise was not added next to the form, until the next attempt", async () => {
		mockCreateSetGroup.mockRejectedValueOnce(new Error("Server exploded"));
		const screen = await render(
			<AddExerciseRow sessionOrDayId="day-1" isSession={false} />,
		);
		const add = screen.getByRole("button", { name: "Add exercise" });

		await userEvent.click(
			screen.getByRole("button", { name: "Select Exercise" }),
		);
		await userEvent.click(add);

		// The form says it too, for after the toast expires.
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Failed to add exercise: Server exploded");

		await userEvent.click(add);

		await expect.element(screen.getByRole("status")).toBeEmptyDOMElement();
	});
});
