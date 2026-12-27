import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { createAuthState } from "@/test/fixtures";
import { queryResult } from "@/test/query-result";
import { AppWrapper } from "./AppWrapper";

const mockUseAuth =
	vi.fn<typeof import("@/components/providers/AuthProvider").useAuth>();

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	Link: ({
		children,
		to,
		activeOptions: _activeOptions,
		...props
	}: {
		children: ReactNode;
		to: string;
		activeOptions?: unknown;
		[key: string]: unknown;
	}) => (
		<a href={to} {...props}>
			{children}
		</a>
	),
	useLocation: ({
		select,
	}: {
		select: (location: { pathname: string }) => unknown;
	}) => select({ pathname: "/" }),
}));

vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/hooks/queries/use-sessions", () => ({
	useCurrentSession: () => queryResult.loaded(undefined),
}));

vi.mock("./AccountNavItem", () => ({
	AccountNavItem: () => (
		<button type="button" aria-label="Account">
			A
		</button>
	),
}));

vi.mock("@/components/providers/ThemeSync", () => ({ ThemeSync: () => null }));
vi.mock("@/components/ui/Toaster", () => ({ Toaster: () => null }));

describe("shell chrome by auth state", () => {
	beforeEach(() => {
		mockUseAuth.mockReset();
	});

	it("shows only the brand while the session is unresolved", async () => {
		mockUseAuth.mockReturnValue(createAuthState({ isLoading: true }));

		const screen = await render(<AppWrapper>content</AppWrapper>);

		await expect
			.element(screen.getByRole("link", { name: "OpenFit" }))
			.toHaveAttribute("href", "/");
		expect(screen.getByRole("link").elements()).toHaveLength(1);
		await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("navigation"))
			.not.toBeInTheDocument();
	});

	it("shows only the brand while the session check has failed", async () => {
		mockUseAuth.mockReturnValue(createAuthState({ sessionCheckFailed: true }));

		const screen = await render(<AppWrapper>content</AppWrapper>);

		await expect
			.element(screen.getByRole("link", { name: "OpenFit" }))
			.toHaveAttribute("href", "/");
		expect(screen.getByRole("link").elements()).toHaveLength(1);
		await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("navigation"))
			.not.toBeInTheDocument();
	});

	it("shows guest chrome once signed out", async () => {
		mockUseAuth.mockReturnValue(createAuthState());

		const screen = await render(<AppWrapper>content</AppWrapper>);

		await expect
			.element(screen.getByRole("link", { name: "Browse exercises" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Change theme" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("navigation"))
			.not.toBeInTheDocument();
	});

	it("shows signed-in chrome once signed in", async () => {
		mockUseAuth.mockReturnValue(createAuthState({ isAuthenticated: true }));

		const screen = await render(<AppWrapper>content</AppWrapper>);

		await expect
			.element(screen.getByRole("button", { name: "Account" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("link", { name: "Browse exercises" }))
			.not.toBeInTheDocument();
	});
});
