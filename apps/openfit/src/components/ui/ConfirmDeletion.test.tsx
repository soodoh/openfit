import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { ConfirmDeletion } from "./ConfirmDeletion";

function deferred() {
	let reject: (reason: unknown) => void = () => undefined;
	let resolve: () => void = () => undefined;
	const promise = new Promise<void>((resolveDelete, rejectDelete) => {
		resolve = resolveDelete;
		reject = rejectDelete;
	});
	return { promise, resolve, reject };
}

describe("ConfirmDeletion", () => {
	it("names the target, starts on Cancel and closes with the deletion", async () => {
		const onConfirm = vi.fn().mockResolvedValue(undefined);
		const onClose = vi.fn();
		const screen = await render(
			<ConfirmDeletion
				open
				title="Delete Lower body?"
				description="This removes the day's exercises."
				action="Delete day"
				onConfirm={onConfirm}
				onClose={onClose}
			/>,
		);
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete Lower body?",
		});
		await expect
			.element(dialog)
			.toHaveAccessibleDescription("This removes the day's exercises.");
		await expect
			.element(dialog.getByRole("button", { name: "Cancel" }))
			.toHaveFocus();
		await userEvent.click(dialog.getByRole("button", { name: "Delete day" }));
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
		expect(onConfirm).toHaveBeenCalledTimes(1);
	});

	it("holds Cancel, dismissal and a second request while the deletion is pending", async () => {
		const request = deferred();
		const onConfirm = vi.fn(() => request.promise);
		const onClose = vi.fn();
		const screen = await render(
			<ConfirmDeletion
				open
				title="Delete stone?"
				description="“stone” will be permanently removed."
				action="Delete weight unit"
				onConfirm={onConfirm}
				onClose={onClose}
			/>,
		);
		const dialog = screen.getByRole("alertdialog", { name: "Delete stone?" });
		await userEvent.click(
			dialog.getByRole("button", { name: "Delete weight unit" }),
		);
		const deleting = dialog.getByRole("button", { name: "Deleting…" });
		await expect.element(deleting).toHaveAttribute("aria-disabled", "true");
		await expect
			.element(dialog.getByRole("button", { name: "Cancel" }))
			.toBeDisabled();
		await userEvent.click(deleting, { force: true });
		await userEvent.keyboard("{Escape}");
		await userEvent.click(dialog.getByRole("button", { name: "Close" }));
		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(onClose).not.toHaveBeenCalled();
		request.resolve();
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
	});

	it("keeps the target in view with the failure, or a fallback without one", async () => {
		const onConfirm = vi
			.fn()
			.mockRejectedValueOnce(new Error("Exercise is in use"))
			.mockRejectedValueOnce("offline");
		const onClose = vi.fn();
		const screen = await render(
			<ConfirmDeletion
				open
				title="Delete Squat?"
				description="“Squat” will be permanently removed."
				action="Delete exercise"
				failure="Couldn't delete Squat. Try again."
				onConfirm={onConfirm}
				onClose={onClose}
			/>,
		);
		const dialog = screen.getByRole("alertdialog", { name: "Delete Squat?" });
		const remove = dialog.getByRole("button", { name: "Delete exercise" });
		await userEvent.click(remove);
		await expect.element(dialog.getByText("Exercise is in use")).toBeVisible();
		await userEvent.click(remove);
		await expect
			.element(dialog.getByText("Couldn't delete Squat. Try again."))
			.toBeVisible();
		await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
		expect(onClose).toHaveBeenCalledWith(false);
	});
});
