import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { DeleteRecordDialog } from "./DeleteRecordDialog";
import { LookupFormModal } from "./LookupFormModal";
import { UserRoleModal } from "./UserRoleModal";

const updateRole = vi.hoisted(() => vi.fn());
vi.mock("@/hooks", () => ({
	useUpdateUserRole: () => ({ mutateAsync: updateRole }),
}));

const coach = {
	id: "u1",
	userId: "u1",
	email: "coach@example.com",
	role: "USER" as const,
};

describe("Admin dialogs", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("resets the lookup draft for another record and explains a non-Error failure", async () => {
		const onSubmit = vi.fn().mockRejectedValue("offline");
		const onClose = vi.fn();
		const screen = await render(
			<LookupFormModal
				open
				onClose={onClose}
				title="Category"
				item={undefined}
				onSubmit={onSubmit}
				isPending={false}
			/>,
		);
		const dialog = screen.getByRole("dialog", { name: "Add category" });
		await expect
			.element(dialog)
			.toHaveAccessibleDescription("Create a shared category name.");
		await userEvent.fill(dialog.getByRole("textbox", { name: "Name" }), "Yoga");
		await userEvent.click(dialog.getByRole("button", { name: "Add category" }));
		await expect
			.element(dialog.getByText("Failed to create category"))
			.toBeVisible();

		await screen.rerender(
			<LookupFormModal
				open
				onClose={onClose}
				title="Category"
				item={{ id: "c1", name: "Cardio" }}
				onSubmit={onSubmit}
				isPending={false}
			/>,
		);
		const edit = screen.getByRole("dialog", { name: "Edit category" });
		await expect
			.element(edit)
			.toHaveAccessibleDescription("Update the name of “Cardio”.");
		await expect
			.element(edit.getByRole("textbox", { name: "Name" }))
			.toHaveValue("Cardio");
		await expect
			.element(edit.getByText("Failed to create category"))
			.not.toBeInTheDocument();
		await userEvent.click(edit.getByRole("button", { name: "Save changes" }));
		await expect
			.element(edit.getByText("Failed to update category"))
			.toBeVisible();
		await userEvent.click(edit.getByRole("button", { name: "Cancel" }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("keeps a pending lookup save stable and ignores a second submit", async () => {
		const onSubmit = vi.fn();
		const screen = await render(
			<LookupFormModal
				open
				onClose={vi.fn()}
				title="Equipment"
				item={{ id: "e1", name: "Barbell" }}
				onSubmit={onSubmit}
				isPending
			/>,
		);
		const saving = screen.getByRole("button", { name: "Saving…" });
		await expect.element(saving).toHaveAttribute("aria-disabled", "true");
		await userEvent.click(saving, { force: true });
		expect(onSubmit).not.toHaveBeenCalled();
		// A pending save can't be dismissed by Escape.
		await userEvent.keyboard("{Escape}");
		await expect
			.element(screen.getByRole("dialog", { name: "Edit equipment" }))
			.toBeVisible();
	});

	it("explains a non-Error deletion failure and prevents a second request while pending", async () => {
		let reject: (reason: unknown) => void = () => undefined;
		const onConfirm = vi.fn(
			() =>
				new Promise((_, rejectDelete) => {
					reject = rejectDelete;
				}),
		);
		const onClose = vi.fn();
		const screen = await render(
			<DeleteRecordDialog
				noun="weight unit"
				name="stone"
				onConfirm={onConfirm}
				onClose={onClose}
				returnFocusRef={createRef()}
			/>,
		);
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete weight unit?",
		});
		await expect
			.element(dialog)
			.toHaveAccessibleDescription(
				"“stone” will be permanently removed. This action cannot be undone.",
			);
		await expect
			.element(dialog.getByRole("button", { name: "Cancel" }))
			.toHaveClass("border-input");
		await userEvent.click(
			dialog.getByRole("button", { name: "Delete weight unit" }),
		);
		const deleting = dialog.getByRole("button", { name: "Deleting…" });
		await expect.element(deleting).toHaveAttribute("aria-disabled", "true");
		await expect
			.element(dialog.getByRole("button", { name: "Cancel" }))
			.toBeDisabled();
		await userEvent.click(deleting, { force: true });
		expect(onConfirm).toHaveBeenCalledTimes(1);
		reject("offline");
		await expect
			.element(dialog.getByText("Failed to delete weight unit"))
			.toBeVisible();
		await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
		expect(onClose).toHaveBeenCalledWith(false);
	});

	it("keeps a failed role change open with its error", async () => {
		updateRole
			.mockRejectedValueOnce(new Error("Failed to update user role"))
			.mockRejectedValueOnce("offline");
		const onClose = vi.fn();
		const screen = await render(
			<UserRoleModal user={coach} onClose={onClose} />,
		);
		const dialog = screen.getByRole("dialog", { name: "Edit role" });
		await expect
			.element(dialog)
			.toHaveAccessibleDescription("Update the role for coach@example.com.");
		const role = dialog.getByRole("combobox", { name: "Role" });
		await expect
			.element(role)
			.toHaveAccessibleDescription("Users can only manage their own data");
		await userEvent.click(role);
		await userEvent.click(screen.getByRole("option", { name: "Admin" }));
		await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
		await expect
			.element(dialog.getByText("Failed to update user role"))
			.toBeVisible();
		await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
		await expect
			.element(dialog.getByText("Failed to update role"))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();
		await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
