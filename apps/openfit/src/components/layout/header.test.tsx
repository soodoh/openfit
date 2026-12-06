import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Header } from "./header";

const mockUseAuth = vi.fn();
const mockUseCurrentSession = vi.fn();
const mockUseUserProfile = vi.fn();
const mockUpdateUserProfile = vi.fn();
const mockSetTheme = vi.fn();
const mockUseTheme = vi.fn();

vi.mock("@tanstack/react-router", () => ({
	Link: ({
		children,
		to,
		activeProps,
		...props
	}: {
		children: ReactNode;
		to: string;
		activeProps?: { className?: string };
		[key: string]: unknown;
	}) => (
		<a href={to} data-active-class={activeProps?.className} {...props}>
			{children}
		</a>
	),
}));

vi.mock("next-themes", () => ({
	useTheme: () => mockUseTheme(),
}));

vi.mock("@/components/providers/auth-provider", () => ({
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/hooks", () => ({
	useCurrentSession: (...args: unknown[]) => mockUseCurrentSession(...args),
	useUserProfile: (...args: unknown[]) => mockUseUserProfile(...args),
	useUpdateUserProfile: () => ({
		mutate: mockUpdateUserProfile,
	}),
}));

vi.mock("./account-nav-item", () => ({
	AccountNavItem: () => <div data-testid="account-nav-item" />,
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
	DropdownMenu: ({ children }: { children: ReactNode }) => <>{children}</>,
	DropdownMenuContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DropdownMenuItem: ({
		children,
		onClick,
	}: {
		children: ReactNode;
		onClick?: () => void;
	}) => (
		<button type="button" onClick={onClick}>
			{children}
		</button>
	),
	DropdownMenuTrigger: ({ children }: { children: ReactNode }) => (
		<>{children}</>
	),
}));

vi.mock("@/components/ui/sheet", () => ({
	Sheet: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	SheetClose: ({ children }: { children: ReactNode }) => <>{children}</>,
	SheetContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	SheetTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
	SheetDescription: ({ children }: { children: ReactNode }) => (
		<p>{children}</p>
	),
	SheetTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

describe("Header", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
		mockUseCurrentSession.mockReturnValue({ data: undefined });
		mockUseUserProfile.mockReturnValue({ data: undefined });
		mockUseTheme.mockReturnValue({
			theme: "system",
			setTheme: mockSetTheme,
		});
	});

	it("renders desktop and mobile navigation with activeProps and disables authenticated queries when logged out", async () => {
		const screen = await render(<Header />);

		expect(mockUseCurrentSession).toHaveBeenCalledWith({ enabled: false });
		expect(mockUseUserProfile).toHaveBeenCalledWith({ enabled: false });

		const home = screen.getByRole("link", { name: "OpenFit", exact: true });
		await expect.element(home).toHaveTextContent("OpenFit");
		await expect.element(home).toHaveAttribute("href", "/");
		const routinesLinks = screen
			.getByRole("link", { name: "Routines" })
			.elements();
		expect(routinesLinks).toHaveLength(2);
		expect(routinesLinks[0].getAttribute("data-active-class")).toContain(
			"underline",
		);
		expect(routinesLinks[1].getAttribute("data-active-class")).toContain(
			"bg-primary/10",
		);

		expect(
			screen.getByRole("link", { name: "Exercises" }).elements(),
		).toHaveLength(2);
		expect(screen.getByRole("link", { name: "Logs" }).elements()).toHaveLength(
			2,
		);
		await expect
			.element(screen.getByRole("link", { name: "Active Workout" }))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Open navigation menu" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("account-nav-item"))
			.toBeInTheDocument();
	});

	it("shows the active workout pill when authenticated with an active session", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseCurrentSession.mockReturnValue({
			data: { id: "session-1", name: "Push Day" },
		});

		const screen = await render(<Header />);

		expect(mockUseCurrentSession).toHaveBeenCalledWith({ enabled: true });
		expect(mockUseUserProfile).toHaveBeenCalledWith({ enabled: true });

		const activeWorkoutLink = screen.getByRole("link", {
			name: "Active Workout",
		});
		await expect.element(activeWorkoutLink).toBeInTheDocument();
		await expect.element(activeWorkoutLink).toHaveAttribute("href", "/workout");
	});

	it("switches themes via next-themes without persisting when anonymous", async () => {
		mockUseTheme.mockReturnValue({
			theme: undefined,
			setTheme: mockSetTheme,
		});

		const screen = await render(<Header />);

		await expect
			.element(screen.getByRole("button", { name: "Change theme" }))
			.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Dark" }));

		expect(mockSetTheme).toHaveBeenCalledWith("dark");
		expect(mockUpdateUserProfile).not.toHaveBeenCalled();
	});

	it("persists theme updates to the user profile when authenticated and profile is loaded", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseUserProfile.mockReturnValue({
			data: { id: "profile-1", theme: "light" },
		});
		mockUseTheme.mockReturnValue({
			theme: "light",
			setTheme: mockSetTheme,
		});

		const screen = await render(<Header />);

		await userEvent.click(screen.getByRole("button", { name: "Dark" }));

		expect(mockSetTheme).toHaveBeenCalledWith("dark");
		expect(mockUpdateUserProfile).toHaveBeenCalledWith({ theme: "dark" });

		mockUseTheme.mockReturnValue({
			theme: "dark",
			setTheme: mockSetTheme,
		});
		await screen.rerender(<Header />);

		await userEvent.click(screen.getByRole("button", { name: "System" }));
		expect(mockSetTheme).toHaveBeenCalledWith("system");
		expect(mockUpdateUserProfile).toHaveBeenCalledWith({ theme: "system" });
	});
});
