import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { DeletionPanel } from "./DeletionPanel";

describe("DeletionPanel", () => {
	it("starts on Cancel, holds both actions while pending and reports it", async () => {
		let resolve: () => void = () => undefined;
		const onConfirm = vi.fn(
			() =>
				new Promise<void>((done) => {
					resolve = done;
				}),
		);
		const onPendingChange = vi.fn();
		const onDeleted = vi.fn();
		const screen = await render(
			<DeletionPanel
				action="Delete gym"
				failure="Couldn't delete Garage. Nothing was removed; try again."
				onConfirm={onConfirm}
				onCancel={vi.fn()}
				onDeleted={onDeleted}
				onPendingChange={onPendingChange}
			>
				<p>This permanently removes Garage.</p>
			</DeletionPanel>,
		);
		const cancel = screen.getByRole("button", { name: "Cancel" });
		await expect.element(cancel).toHaveFocus();
		await userEvent.click(screen.getByRole("button", { name: "Delete gym" }));
		const deleting = screen.getByRole("button", { name: "Deleting…" });
		await expect.element(deleting).toHaveAttribute("aria-disabled", "true");
		await expect.element(cancel).toBeDisabled();
		expect(onPendingChange).toHaveBeenLastCalledWith(true);
		await userEvent.click(deleting, { force: true });
		expect(onConfirm).toHaveBeenCalledTimes(1);
		resolve();
		await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
	});

	it("keeps the panel with its failure and lets the lifter cancel", async () => {
		const onCancel = vi.fn();
		const onPendingChange = vi.fn();
		const screen = await render(
			<DeletionPanel
				action="Delete workout"
				failure="Couldn't delete this workout. Try again."
				onConfirm={vi.fn().mockRejectedValue(new Error("500"))}
				onCancel={onCancel}
				onDeleted={vi.fn()}
				onPendingChange={onPendingChange}
			>
				<p>Delete Push day?</p>
			</DeletionPanel>,
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Delete workout" }),
		);
		await expect
			.element(screen.getByText("Couldn't delete this workout. Try again."))
			.toBeVisible();
		expect(onPendingChange).toHaveBeenLastCalledWith(false);
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(onCancel).toHaveBeenCalledTimes(1);
	});
});
