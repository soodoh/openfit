import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import { SetType } from "@/lib/types";
import { createWorkoutSession, createWorkoutSet } from "@/test/fixtures";
import { SetTypeMenu } from "./SetTypeMenu";

const mockUpdateSet = vi.fn();

vi.mock("@/hooks", () => ({
	useUpdateSet: () => ({ mutateAsync: mockUpdateSet }),
}));

const set = createWorkoutSet({ type: SetType.NORMAL });

async function chooseDropset() {
	const screen = await render(<SetTypeMenu set={set} setNum={1} />);
	await userEvent.click(screen.getByRole("button", { name: "1" }));
	await userEvent.click(page.getByRole("menuitem", { name: "Dropset" }));
}

describe("SetTypeMenu", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockUpdateSet.mockResolvedValue(createWorkoutSession());
	});

	it("changes the set type and closes the menu", async () => {
		await chooseDropset();

		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
		expect(mockUpdateSet).toHaveBeenCalledWith({
			id: "set-1",
			type: SetType.DROPSET,
		});
	});

	it("keeps the menu open and says the type was not changed when saving fails", async () => {
		mockUpdateSet.mockRejectedValueOnce(new Error("Server exploded"));

		await chooseDropset();

		// A dialog covers the toast, so the menu says it too.
		await expect
			.element(page.getByRole("status"))
			.toHaveTextContent("Couldn't change the set type. Try again.");
		await expect.element(page.getByRole("menu")).toBeVisible();
		expect(getToastsSnapshot()).toEqual([
			expect.objectContaining({
				title: "Couldn't change the set type",
				description: "Server exploded",
				variant: "destructive",
			}),
		]);

		await userEvent.click(page.getByRole("menuitem", { name: "Dropset" }));

		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
	});

	it("sends one change at a time", async () => {
		const request = Promise.withResolvers<unknown>();
		mockUpdateSet.mockReturnValueOnce(request.promise);
		await chooseDropset();

		await userEvent.click(page.getByRole("menuitem", { name: "Failure" }));
		expect(mockUpdateSet).toHaveBeenCalledTimes(1);
		request.resolve(createWorkoutSession());

		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
	});

	it("still says so when the menu was dismissed before saving failed", async () => {
		const request = Promise.withResolvers<unknown>();
		mockUpdateSet.mockReturnValueOnce(request.promise);
		await chooseDropset();
		await userEvent.keyboard("{Escape}");
		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();

		request.reject(new Error("Server exploded"));

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toHaveLength(1);
		});
		await userEvent.click(page.getByRole("button", { name: "1" }));
		await expect
			.element(page.getByRole("status"))
			.toHaveTextContent("Couldn't change the set type. Try again.");
	});

	it("drops the message once the menu is closed", async () => {
		mockUpdateSet.mockRejectedValueOnce(new Error("Server exploded"));
		await chooseDropset();
		await expect.element(page.getByRole("status")).not.toBeEmptyDOMElement();

		await userEvent.keyboard("{Escape}");
		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
		await userEvent.click(page.getByRole("button", { name: "1" }));

		await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
	});
});
