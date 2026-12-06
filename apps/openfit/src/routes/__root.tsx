/// <reference types="vite/client" />

import jakartaLatin from "@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url";
import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { AppWrapper } from "@/components/layout/app-wrapper";
import { AuthProvider } from "@/components/providers/auth-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import "@/styles/globals.css";

function RootDocument({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	const chrome = useRef<HTMLMetaElement>(null);
	useEffect(() => {
		const meta = chrome.current;
		if (!meta) return;

		// Start after hydration so React can claim the original Light fallback.
		// next-themes owns resolution; browser chrome just follows the shell.
		const root = document.documentElement;
		const sync = () => {
			const surface = getComputedStyle(root).getPropertyValue("--card").trim();
			if (surface) meta.content = surface;
		};
		const observer = new MutationObserver(sync);
		observer.observe(root, { attributes: true, attributeFilter: ["class"] });
		sync();
		return () => observer.disconnect();
	}, []);

	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
				<meta ref={chrome} name="theme-color" content="#ffffff" />
			</head>
			<body className="font-sans">
				{children}
				<Scripts />
			</body>
		</html>
	);
}
function RootComponent() {
	return (
		<RootDocument>
			<ThemeProvider
				attribute="class"
				defaultTheme="system"
				enableSystem
				disableTransitionOnChange
			>
				<QueryProvider>
					<AuthProvider>
						<AppWrapper>
							<Outlet />
						</AppWrapper>
					</AuthProvider>
				</QueryProvider>
			</ThemeProvider>
		</RootDocument>
	);
}
export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{ title: "OpenFit" },
			{ name: "description", content: "Open source fitness app" },
			{ name: "apple-mobile-web-app-capable", content: "yes" },
		],
		links: [
			{
				rel: "preload",
				as: "font",
				href: jakartaLatin,
				type: "font/woff2",
				crossOrigin: "anonymous",
			},
			{ rel: "icon", href: "/favicon.svg" },
			{ rel: "manifest", href: "/manifest.webmanifest" },
			{ rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
		],
	}),
	component: RootComponent,
});
export default Route;
