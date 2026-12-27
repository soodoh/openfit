import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { createAuthState, createUserProfile } from "@/test/fixtures";
import { queryResult } from "@/test/query-result";
import { ThemeSync } from "./ThemeSync";

const mockSetTheme = vi.fn();
const mockUseAuth =
	vi.fn<typeof import("@/components/providers/AuthProvider").useAuth>();
const mockUseUserProfile = vi.fn<typeof import("@/hooks").useUserProfile>();

vi.mock("next-themes", () => ({
	useTheme: () => ({
		setTheme: mockSetTheme,
	}),
}));

vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/hooks", () => ({
	useUserProfile: () => mockUseUserProfile(),
}));

describe("ThemeSync", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("syncs the stored theme when the user is authenticated", async () => {
		mockUseAuth.mockReturnValue(createAuthState({ isAuthenticated: true }));
		mockUseUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ theme: "dark" })),
		);

		await render(<ThemeSync />);

		expect(mockSetTheme).toHaveBeenCalledWith("dark");
	});

	it("does not sync a theme when the user is anonymous", async () => {
		mockUseAuth.mockReturnValue(createAuthState());
		mockUseUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ theme: "light" })),
		);

		await render(<ThemeSync />);

		expect(mockSetTheme).not.toHaveBeenCalled();
	});
});
