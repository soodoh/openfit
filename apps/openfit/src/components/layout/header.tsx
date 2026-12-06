import { Link } from "@tanstack/react-router";
import { Monitor, Moon, Play, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spotter } from "@/components/ui/Spotter";
import { AccountNavItem } from "./account-nav-item";
import { PrimaryNav } from "./primary-nav";
import { ThemeMenuOptions } from "./theme-menu-options";

function GuestThemeMenu() {
	const { theme } = useTheme();
	// Keep the trigger stable until the browser's stored preference is available.
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const Icon = !mounted
		? Monitor
		: theme === "light"
			? Sun
			: theme === "dark"
				? Moon
				: Monitor;
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Change theme"
					disabled={!mounted}
					className="size-11"
				>
					<Icon className="size-5" aria-hidden="true" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<ThemeMenuOptions />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function ResumeWorkoutLink({ mobile = false }: { mobile?: boolean }) {
	return (
		<Link
			to="/workout"
			className={`tempo-focus flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control bg-active-bg px-3 text-tempo-small text-active-fg hover:underline ${mobile ? "w-full" : "hidden md:flex"}`}
		>
			<Play className="size-4" aria-hidden="true" />
			Resume workout
		</Link>
	);
}

export function Header({
	signedIn,
	showResume,
}: {
	signedIn: boolean;
	showResume: boolean;
}) {
	return (
		<header
			className={`border-b bg-card pt-[env(safe-area-inset-top)] text-card-foreground ${signedIn ? "md:sticky md:top-0 md:z-30" : ""}`}
		>
			<div
				className={`mx-auto flex w-full max-w-(--breakpoint-xl) items-center px-4 sm:px-6 lg:px-8 ${signedIn ? "h-(--shell-header-row)" : "py-3"}`}
			>
				<Link
					to="/"
					activeOptions={{ exact: true, includeSearch: false }}
					data-overlay-focus-fallback=""
					className="tempo-focus inline-flex min-h-11 items-center rounded-control"
				>
					<Spotter />
				</Link>
				{signedIn && <PrimaryNav placement="top" />}
				<div className="ml-auto flex items-center gap-1.5 sm:gap-2">
					{signedIn ? (
						<>
							{showResume && <ResumeWorkoutLink />}
							<AccountNavItem />
						</>
					) : (
						<>
							<Link
								to="/exercises"
								className="tempo-focus inline-flex min-h-11 items-center rounded-control px-2 text-tempo-small text-primary hover:underline"
							>
								Browse exercises
							</Link>
							<GuestThemeMenu />
						</>
					)}
				</div>
			</div>
		</header>
	);
}
