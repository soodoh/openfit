import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { toast } from "@/lib/toast";
import { Toaster } from "./Toaster";

describe("Toaster", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(() => {
		toast.clear();
	});

	it("renders an accessible notifications region and displays info, success, and error toasts", async () => {
		const screen = await render(<Toaster />);
		const region = screen.getByRole("region", { name: "Notifications" });

		await expect.element(region).toBeInTheDocument();
		await expect.element(screen.getByRole("status")).toBeInTheDocument();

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

		await expect.element(region.getByText("Set deleted")).toBeInTheDocument();
		await expect
			.element(region.getByText("You can undo this action"))
			.toBeInTheDocument();
		await expect.element(region.getByText("Workout saved")).toBeInTheDocument();
		await expect
			.element(region.getByText("Failed to save"))
			.toBeInTheDocument();
		await expect.element(region.getByText("Network error")).toBeInTheDocument();
		await expect
			.element(
				screen
					.getByRole("status")
					.getByText("Failed to save. Network error", { exact: true }),
			)
			.toBeInTheDocument();
	});

	it("announces a notice once without moving focus, and defers expiry while hovered or focused", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
		try {
			await render(
				<>
					<button type="button">Edit workout</button>
					<Toaster />
				</>,
			);
			const editor = page.getByRole("button", { name: "Edit workout" });
			await editor.click();
			toast.success("Workout saved");
			const region = page.getByRole("region", { name: "Notifications" });
			const notice = region.getByText("Workout saved");
			await expect
				.element(page.getByRole("status"))
				.toHaveTextContent("Workout saved");
			await expect.element(editor).toHaveFocus();
			vi.advanceTimersByTime(4000);
			await userEvent.hover(notice);
			vi.advanceTimersByTime(6000);
			await expect.element(notice).toBeVisible();
			const dismiss = region.getByRole("button", {
				name: "Dismiss notification",
			});
			await userEvent.tab();
			await expect.element(dismiss).toHaveFocus();
			await userEvent.hover(editor);
			vi.advanceTimersByTime(6000);
			await expect.element(notice).toBeVisible();
			await userEvent.tab({ shift: true });
			await expect.element(editor).toHaveFocus();
			vi.advanceTimersByTime(1000);
			await expect.element(notice).not.toBeInTheDocument();
		} finally {
			vi.useRealTimers();
		}
	});

	it("executes action callbacks and dismisses the toast when action or dismiss buttons are clicked", async () => {
		const onUndo = vi.fn();
		const screen = await render(<Toaster />);
		const region = screen.getByRole("region", { name: "Notifications" });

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

		await expect.element(region.getByText("Save error")).toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: "Dismiss notification" }),
		);
		await expect
			.element(screen.getByText("Save error"))
			.not.toBeInTheDocument();
	});
});
