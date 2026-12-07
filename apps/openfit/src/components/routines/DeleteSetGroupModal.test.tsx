import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { WorkoutSetGroup } from "@/lib/types";
import { DeleteSetGroupModal } from "./DeleteSetGroupModal";

const mockDeleteSetGroup = vi.fn();

vi.mock("@/hooks", () => ({
	useDeleteSetGroup: () => ({
		mutateAsync: mockDeleteSetGroup,
	}),
}));

const setGroup = {
	id: "set-group-1",
	sets: [{}, {}, {}],
} as unknown as WorkoutSetGroup;

function renderModal(onClose = vi.fn(), onDeleted = vi.fn()) {
	return {
		onClose,
		onDeleted,
		rendered: render(
			<DeleteSetGroupModal
				open
				onClose={onClose}
				setGroup={setGroup}
				groupTitle="Barbell Row"
				onDeleted={onDeleted}
				returnFocusRef={{ current: null }}
			/>,
		),
	};
}

describe("DeleteSetGroupModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("names the exercise and its sets, then deletes it on confirmation", async () => {
		mockDeleteSetGroup.mockResolvedValue({});
		const { onClose, onDeleted, rendered } = renderModal();
		await rendered;
		const confirm = page.getByRole("alertdialog", {
			name: "Delete Barbell Row?",
		});
		await expect
			.element(confirm)
			.toHaveAccessibleDescription("This removes the exercise and its 3 sets.");

		await userEvent.click(
			confirm.getByRole("button", { name: "Delete exercise" }),
		);

		await vi.waitFor(() => {
			expect(mockDeleteSetGroup).toHaveBeenCalledWith("set-group-1");
			expect(onDeleted).toHaveBeenCalledTimes(1);
			expect(onClose).toHaveBeenCalledTimes(1);
		});
	});

	it("closes without deleting on Cancel", async () => {
		const { onClose, rendered } = renderModal();
		await rendered;

		await userEvent.click(page.getByRole("button", { name: "Cancel" }));

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(mockDeleteSetGroup).not.toHaveBeenCalled();
	});

	it("keeps the confirmation open with the error when deletion fails", async () => {
		mockDeleteSetGroup.mockRejectedValue(new Error("Server unavailable"));
		const { onClose, onDeleted, rendered } = renderModal();
		await rendered;
		const confirm = page.getByRole("alertdialog", {
			name: "Delete Barbell Row?",
		});

		await userEvent.click(
			confirm.getByRole("button", { name: "Delete exercise" }),
		);

		await expect
			.element(confirm.getByRole("status"))
			.toHaveTextContent("Server unavailable");
		expect(onClose).not.toHaveBeenCalled();
		expect(onDeleted).not.toHaveBeenCalled();
	});

	it("offers a retry message for an unexplained failure and dismisses on Escape", async () => {
		mockDeleteSetGroup.mockRejectedValue("offline");
		const { onClose, rendered } = renderModal();
		await rendered;
		const confirm = page.getByRole("alertdialog", {
			name: "Delete Barbell Row?",
		});

		await userEvent.click(
			confirm.getByRole("button", { name: "Delete exercise" }),
		);
		await expect
			.element(confirm.getByRole("status"))
			.toHaveTextContent("Couldn't delete. Try again.");
		await userEvent.keyboard("{Escape}");

		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
