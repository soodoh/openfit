import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { ThemeSync } from "@/components/providers/ThemeSync";
import { Toaster } from "@/components/ui/Toaster";
import { toast } from "@/lib/toast";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createTestQueryClient } from "@/test/query-client";
import { AccountNavItem } from "./AccountNavItem";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useNavigate: () => vi.fn(),
}));

vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => ({ isAuthenticated: true }),
	signOut: vi.fn(),
}));

vi.mock("@/components/profile/ProfileModal", () => ({
	ProfileModal: () => null,
}));

/** A server whose saved theme is light, and which answers a save as told. */
function stubProfileApi(save: () => Promise<Response>) {
	let theme = "light";
	const saveTheme = vi.fn(async (body: string) => {
		const response = await save();
		if (response.ok) theme = JSON.parse(body).theme;
		return response;
	});
	vi.stubGlobal("fetch", (_url: string, init?: RequestInit) =>
		init?.method === "PATCH"
			? saveTheme(String(init.body))
			: Promise.resolve(createJsonSuccessResponse({ theme, role: "USER" })),
	);
	return saveTheme;
}

// The real theme provider, ThemeSync and profile hooks run, as in the app.
async function pickDarkTheme() {
	const screen = await render(
		<ThemeProvider attribute="class">
			<QueryClientProvider client={createTestQueryClient()}>
				<ThemeSync />
				<AccountNavItem />
				<Toaster />
			</QueryClientProvider>
		</ThemeProvider>,
	);
	const account = screen.getByRole("button", { name: "Account" });
	const dark = screen.getByRole("menuitemradio", { name: "Dark" });
	await expect.poll(() => document.documentElement.className).toBe("light");
	await account.click();
	await dark.click();
	return {
		failure: screen.getByText("Couldn't save your theme"),
		/** The Toaster's live region, which holds the text of every notice. */
		notices: screen.getByRole("status"),
		/** Reopens the menu once the save has ended and its items are usable. */
		reopenMenu: async () => {
			await account.click();
			await expect.element(dark).not.toHaveAttribute("aria-disabled");
		},
	};
}

describe("AccountNavItem theme change", () => {
	beforeEach(() => {
		toast.clear();
		localStorage.clear();
		document.documentElement.className = "";
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([
		[
			"the server rejects the save",
			() => Promise.resolve(createJsonErrorResponse("Save failed")),
		],
		[
			"the network is down",
			() => Promise.reject(new TypeError("Failed to fetch")),
		],
	])("says the theme was not saved when %s", async (_, save) => {
		stubProfileApi(save);

		const { failure } = await pickDarkTheme();

		await expect.element(failure).toBeVisible();
		expect(document.documentElement.className).toBe("dark");
	});

	it("shows no message when the save succeeds", async () => {
		const saveTheme = stubProfileApi(() =>
			Promise.resolve(createJsonSuccessResponse({})),
		);

		const { notices, reopenMenu } = await pickDarkTheme();
		await reopenMenu();

		expect(saveTheme).toHaveBeenCalledExactlyOnceWith('{"theme":"dark"}');
		await expect.poll(() => document.documentElement.className).toBe("dark");
		await expect.element(notices).toBeEmptyDOMElement();
	});
});
