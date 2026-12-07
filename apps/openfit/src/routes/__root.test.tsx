import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { getRouteComponent } from "@/test/route";
import RootRoute from "./__root";

const RootPage = getRouteComponent(RootRoute);

const mockHeadContent = vi.fn(() => null);

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
		"@tanstack/react-router",
	);

	return {
		...actual,
		HeadContent: () => mockHeadContent(),
		Outlet: () => <div data-testid="route-outlet">route outlet</div>,
		Scripts: () => <div data-testid="scripts" />,
	};
});

vi.mock("@/components/layout/AppWrapper", () => ({
	AppWrapper: ({ children }: { children: ReactNode }) => (
		<div data-testid="app-wrapper">{children}</div>
	),
}));

vi.mock("@/components/providers/AuthProvider", () => ({
	AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/providers/QueryProvider", () => ({
	QueryProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/providers/ThemeProvider", () => ({
	ThemeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

describe("root route", () => {
	it("declares the document head metadata and wraps the shell providers", async () => {
		mockHeadContent.mockClear();
		// The root head() ignores its match context, so an empty one is enough here.
		const head = await RootRoute.options.head?.(
			{} as Parameters<NonNullable<typeof RootRoute.options.head>>[0],
		);

		expect(head?.meta).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ charSet: "utf8" }),
				expect.objectContaining({ title: "OpenFit" }),
				expect.objectContaining({
					name: "description",
					content: "Open source fitness app",
				}),
				expect.objectContaining({
					name: "apple-mobile-web-app-capable",
					content: "yes",
				}),
			]),
		);
		expect(head?.links).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ rel: "icon", href: "/favicon.svg" }),
				expect.objectContaining({
					rel: "manifest",
					href: "/manifest.webmanifest",
				}),
				expect.objectContaining({
					rel: "apple-touch-icon",
					href: "/apple-touch-icon.png",
				}),
				expect.objectContaining({
					rel: "preload",
					as: "font",
					href: expect.stringMatching(/plus-jakarta-sans-latin.*\.woff2/),
					crossOrigin: "anonymous",
				}),
			]),
		);
		expect(
			head?.links?.some(
				(link) =>
					typeof link?.href === "string" &&
					(link.href.includes("fonts.googleapis.com") ||
						link.href.includes("fonts.gstatic.com")),
			),
		).toBe(false);

		const screen = await render(<RootPage />);

		expect(mockHeadContent).toHaveBeenCalledTimes(1);
		await expect.element(screen.getByTestId("scripts")).toBeInTheDocument();
		await expect.element(screen.getByTestId("app-wrapper")).toBeInTheDocument();
		await expect
			.element(screen.getByTestId("route-outlet"))
			.toBeInTheDocument();
	});
});
