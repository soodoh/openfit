import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { queryResult } from "@/test/query-result";
import { AppWrapper } from "./AppWrapper";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useLocation: () => "/",
}));

vi.mock("@/hooks/queries/use-sessions", () => ({
	useCurrentSession: () => queryResult.loaded(undefined),
}));

vi.mock("./Header", () => ({
	Header: () => <div data-testid="header-shell" />,
}));

vi.mock("@/components/providers/ThemeSync", () => ({
	ThemeSync: () => <div data-testid="theme-sync-shell" />,
}));

vi.mock("@/components/ui/Toaster", () => ({
	Toaster: () => <div data-testid="toaster-shell" />,
}));

describe("AppWrapper", () => {
	it("renders the header, theme sync, toaster, and child content in the app shell", async () => {
		const screen = await render(
			<AppWrapper>
				<main data-testid="app-child">app content</main>
			</AppWrapper>,
		);

		await expect
			.element(screen.getByTestId("theme-sync-shell"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("header-shell"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("toaster-shell"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("app-child"))
			.toHaveTextContent("app content");
		const wrapper = screen
			.getByTestId("app-child")
			.element()
			.closest(".min-h-dvh");
		expect(wrapper).not.toBeNull();
	});
});
