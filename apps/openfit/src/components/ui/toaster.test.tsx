import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { toast } from "@/lib/toast";
import { Toaster } from "./toaster";

describe("Toaster", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(() => {
		toast.clear();
	});

	it("renders an accessible notifications region and displays info, success, and error toasts", async () => {
		const screen = await render(<Toaster />);

		await expect
			.element(screen.getByRole("region", { name: "Notifications" }))
			.toBeInTheDocument();

		toast.info({
			title: "Set deleted",
			description: "You can undo this action",
			duration: 0,
		});
		toast.success({ title: "Workout saved", duration: 0 });
		toast.error({
			title: "Failed to save",
			description: "Network error",
			duration: 0,
		});

		await expect.element(screen.getByText("Set deleted")).toBeInTheDocument();
		await expect
			.element(screen.getByText("You can undo this action"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Workout saved")).toBeInTheDocument();
		await expect
			.element(screen.getByRole("alert").getByText("Failed to save"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("alert").getByText("Network error"))
			.toBeInTheDocument();
	});

	it("executes action callbacks and dismisses the toast when action or dismiss buttons are clicked", async () => {
		const onUndo = vi.fn();
		const screen = await render(<Toaster />);

		toast.info({
			title: "Set deleted",
			action: { label: "Undo", onClick: onUndo },
			duration: 0,
		});
		toast.error({
			title: "Save error",
			action: { label: "Retry", onClick: vi.fn() },
			duration: 0,
		});

		await expect
			.element(screen.getByRole("button", { name: "Undo" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Undo" }));

		expect(onUndo).toHaveBeenCalledTimes(1);
		await expect
			.element(screen.getByText("Set deleted"))
			.not.toBeInTheDocument();

		await expect.element(screen.getByText("Save error")).toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: "Dismiss notification" }),
		);
		await expect
			.element(screen.getByText("Save error"))
			.not.toBeInTheDocument();
	});
});
