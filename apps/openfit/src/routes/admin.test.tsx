import { createAuthClient } from "better-auth/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { failWith, holdAnswer, stubFetch, succeedWith } from "@/test/fetch";
import { createAuthState } from "@/test/fixtures";
import { getRouteComponent } from "@/test/route";
import AdminRoute from "./admin";

const AdminPage = getRouteComponent(AdminRoute);

const mockNavigate = vi.fn();
const mockUseAuth =
	vi.fn<typeof import("@/components/providers/AuthProvider").useAuth>();
const mockParseResponseJson = vi.fn();
const mockFetch = vi.fn();
const mockAuthSession = vi.fn();

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
		"@tanstack/react-router",
	);

	return {
		...actual,
		useNavigate: () => mockNavigate,
	};
});

vi.mock("@/components/providers/AuthProvider", async (importOriginal) => ({
	...(await importOriginal<object>()),
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => mockAuthSession() },
}));

vi.mock("@/components/admin/AdminPage", () => ({
	AdminPage: () => <div data-testid="admin-page">admin page</div>,
}));

vi.mock("@/lib/request-helpers", () => ({
	parseResponseJson: (...args: unknown[]) => mockParseResponseJson(...args),
}));

describe("admin route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseAuth.mockReturnValue(createAuthState());
		mockParseResponseJson.mockResolvedValue({ isAdmin: true });
		mockFetch.mockResolvedValue({ ok: true });
		vi.stubGlobal("fetch", mockFetch);
	});

	it("redirects anonymous users to sign in", async () => {
		await render(<AdminPage />);

		await vi.waitFor(() => {
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/signin" });
		});
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("shows a loading spinner while auth is still loading", async () => {
		mockUseAuth.mockReturnValue(createAuthState({ isLoading: true }));

		const screen = await render(<AdminPage />);

		// Loading spinner is shown; admin-page is not present
		await vi.waitFor(() => {
			expect(screen.container.querySelector(".animate-spin")).not.toBeNull();
		});
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("offers a retry, without redirecting, when the session check failed", async () => {
		const retrySessionCheck = vi.fn();
		mockUseAuth.mockReturnValue(
			createAuthState({ sessionCheckFailed: true, retrySessionCheck }),
		);

		const screen = await render(<AdminPage />);

		await screen.getByRole("button", { name: "Try again" }).click();
		expect(retrySessionCheck).toHaveBeenCalledOnce();
		expect(mockNavigate).not.toHaveBeenCalled();
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("shows the admin page after confirming admin access", async () => {
		mockUseAuth.mockReturnValue(createAuthState({ isAuthenticated: true }));
		mockFetch.mockResolvedValue({ ok: true });
		mockParseResponseJson.mockResolvedValue({ isAdmin: true });

		await render(<AdminPage />);

		await vi.waitFor(() =>
			expect(document.querySelector("[data-testid='admin-page']")).toBeTruthy(),
		);

		expect(mockFetch).toHaveBeenCalledWith("/api/admin/check");
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("returns to the dashboard when the admin check fails", async () => {
		mockUseAuth.mockReturnValue(createAuthState({ isAuthenticated: true }));
		mockFetch.mockResolvedValue({ ok: true });
		mockParseResponseJson.mockResolvedValue({ isAdmin: false });

		await render(<AdminPage />);

		await vi.waitFor(() => {
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/" });
		});
		expect(document.querySelector("[data-testid='admin-page']")).toBeNull();
	});
});

describe("admin route retrying a failed session check", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockParseResponseJson.mockResolvedValue({ isAdmin: true });
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** The real provider and auth client, so a retry looks as it does in the app. */
	async function renderFailedCheck() {
		const api = stubFetch({
			"/api/auth/get-session": failWith(),
			"/api/admin/check": succeedWith({}),
		});
		const client = createAuthClient({ baseURL: window.location.origin });
		mockAuthSession.mockImplementation(client.useSession);
		const { useAuth } = await vi.importActual<
			typeof import("@/components/providers/AuthProvider")
		>("@/components/providers/AuthProvider");
		mockUseAuth.mockImplementation(useAuth);
		const screen = await render(
			<AuthProvider>
				<AdminPage />
			</AuthProvider>,
		);
		const retry = screen.getByRole("button", { name: "Try again" });
		await expect.element(retry).toBeVisible();
		const button = retry.element() as HTMLButtonElement;
		button.focus();
		return { api, screen, button };
	}

	it("keeps the same button, with focus, while the check is made again and fails", async () => {
		const { api, button } = await renderFailedCheck();
		const held = holdAnswer();
		api.answer("/api/auth/get-session", held);

		await userEvent.keyboard("{Enter}");

		await expect.element(button).toHaveTextContent("Checking…");
		await expect.element(button).toHaveAttribute("aria-disabled", "true");
		await expect.element(button).toHaveFocus();

		await userEvent.keyboard("{Enter}");
		held.release(failWith());

		await expect.element(button).toHaveTextContent("Try again");
		await expect.element(button).toHaveAttribute("aria-disabled", "false");
		await expect.element(button).toHaveFocus();
		expect(api.calls("/api/auth/get-session")).toHaveLength(2);
		expect(mockNavigate).not.toHaveBeenCalled();
		expect(api.calls("/api/admin/check")).toHaveLength(0);
	});

	it("shows an admin the admin page once a retry succeeds", async () => {
		const { api, screen, button } = await renderFailedCheck();
		api.answer(
			"/api/auth/get-session",
			succeedWith({ session: { id: "session-1" }, user: { id: "user-1" } }),
		);

		await userEvent.keyboard("{Enter}");

		await expect.element(screen.getByTestId("admin-page")).toBeVisible();
		await expect.element(button).not.toBeInTheDocument();
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("sends a guest to sign in once a retry succeeds", async () => {
		const { api } = await renderFailedCheck();
		api.answer("/api/auth/get-session", succeedWith(null));

		await userEvent.keyboard("{Enter}");

		await vi.waitFor(() =>
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/signin" }),
		);
		expect(api.calls("/api/admin/check")).toHaveLength(0);
	});
});
