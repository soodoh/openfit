import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createWorkoutSession, createWorkoutSetGroup } from "@/test/fixtures";
import { EditSetCommentModal } from "./EditSetCommentModal";

const mockUpdateSetGroup = vi.fn();

vi.mock("@/hooks", () => ({
	useUpdateSetGroup: () => ({ mutateAsync: mockUpdateSetGroup }),
}));

const setGroup = createWorkoutSetGroup({ id: "group-1" });
const comment = page.getByRole("textbox", { name: "Comment" });
const update = page.getByRole("button", { name: "Update" });

describe("EditSetCommentModal", () => {
	const onClose = vi.fn();
	const modal = (open: boolean) => (
		<EditSetCommentModal open={open} onClose={onClose} setGroup={setGroup} />
	);

	beforeEach(() => {
		vi.clearAllMocks();
		mockUpdateSetGroup.mockResolvedValue(createWorkoutSession());
	});

	it("saves the comment that was typed", async () => {
		await render(modal(true));

		await comment.fill("Slow negatives");
		await userEvent.click(update);

		expect(mockUpdateSetGroup).toHaveBeenCalledExactlyOnceWith({
			id: "group-1",
			comment: "Slow negatives",
		});
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
	});

	it("stays open with the comment and shows an error when saving fails", async () => {
		mockUpdateSetGroup.mockRejectedValueOnce(new Error("Server exploded"));
		await render(modal(true));

		await comment.fill("Slow negatives");
		await userEvent.click(update);

		await expect
			.element(page.getByRole("status"))
			.toHaveTextContent(
				"Couldn't save the comment. Your changes are kept; try again.",
			);
		await expect.element(comment).toHaveValue("Slow negatives");
		expect(onClose).not.toHaveBeenCalled();

		await userEvent.click(update);

		await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
		await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
	});

	it("can't be dismissed or resubmitted while saving, so a failure is seen", async () => {
		const request = Promise.withResolvers<unknown>();
		mockUpdateSetGroup.mockReturnValueOnce(request.promise);
		await render(modal(true));
		await comment.fill("Slow negatives");

		await userEvent.click(update);

		await expect.element(update).toBeDisabled();
		await expect
			.element(page.getByRole("button", { name: "Cancel" }))
			.toBeDisabled();
		await userEvent.keyboard("{Escape}");
		await userEvent.click(page.getByRole("button", { name: "Cancel edits" }));
		expect(onClose).not.toHaveBeenCalled();

		request.reject(new Error("Server exploded"));

		await expect.element(update).toBeEnabled();
	});

	it("drops the error when the dialog is cancelled", async () => {
		mockUpdateSetGroup.mockRejectedValueOnce(new Error("Server exploded"));
		const screen = await render(modal(true));
		await userEvent.click(update);
		await expect.element(page.getByRole("status")).not.toBeEmptyDOMElement();

		await userEvent.click(page.getByRole("button", { name: "Cancel" }));
		await screen.rerender(modal(false));
		await screen.rerender(modal(true));

		await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
	});
});
