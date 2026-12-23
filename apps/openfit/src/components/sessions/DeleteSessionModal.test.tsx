import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { DeleteSessionModal } from "./DeleteSessionModal";

const mockDeleteSession = vi.fn();

vi.mock("@/hooks", () => ({
	useDeleteSession: () => ({ mutateAsync: mockDeleteSession }),
}));

const dialog = page.getByRole("alertdialog", { name: "Delete Session" });
const confirm = dialog.getByRole("button", { name: "Delete session" });

describe("DeleteSessionModal", () => {
	const onClose = vi.fn();

	beforeEach(() => {
		vi.clearAllMocks();
		mockDeleteSession.mockResolvedValue({});
	});

	it("stays open with the server's message when deleting fails", async () => {
		mockDeleteSession.mockRejectedValueOnce(new Error("Server exploded"));
		await render(
			<DeleteSessionModal open onClose={onClose} sessionId="session-1" />,
		);

		await userEvent.click(confirm);

		await expect
			.element(dialog.getByRole("status"))
			.toHaveTextContent("Server exploded");
		expect(onClose).not.toHaveBeenCalled();

		await userEvent.click(confirm);

		await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
		expect(mockDeleteSession).toHaveBeenLastCalledWith("session-1");
	});
});
