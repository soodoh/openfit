import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createWorkoutSession, createWorkoutSetGroup } from "@/test/fixtures";
import { DeleteSetGroupModal } from "./DeleteSetGroupModal";

const mockDeleteSetGroup = vi.fn();

vi.mock("@/hooks", () => ({
	useDeleteSetGroup: () => ({
		mutateAsync: mockDeleteSetGroup,
	}),
}));

const setGroup = createWorkoutSetGroup({ sets: [{}, {}, {}] });

const nextGroup = document.createElement("button");

function renderModal(onClose = vi.fn()) {
	const returnFocusRef = { current: null as HTMLElement | null };
	return {
		onClose,
		returnFocusRef,
		rendered: render(
			<DeleteSetGroupModal
				open
				onClose={onClose}
				setGroup={setGroup}
				owner={{ type: "session", id: "session-1" }}
				groupTitle="Barbell Row"
				chooseReturnFocus={() => nextGroup}
				returnFocusRef={returnFocusRef}
			/>,
		),
	};
}

describe("DeleteSetGroupModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("names the exercise and its sets, then deletes it on confirmation", async () => {
		const deletion = Promise.withResolvers<unknown>();
		mockDeleteSetGroup.mockReturnValue(deletion.promise);
		const { onClose, returnFocusRef, rendered } = renderModal();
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
			expect(mockDeleteSetGroup).toHaveBeenCalledWith({
				id: "set-group-1",
				owner: { type: "session", id: "session-1" },
			});
		});
		// Set before the delete settles, since the group can unmount this first.
		expect(returnFocusRef.current).toBe(nextGroup);
		expect(onClose).not.toHaveBeenCalled();
		deletion.resolve(createWorkoutSession());
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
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
		const { onClose, returnFocusRef, rendered } = renderModal();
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
		expect(returnFocusRef.current).toBeNull();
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
