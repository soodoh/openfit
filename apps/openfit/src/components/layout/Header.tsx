import { Link, useLocation } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { Spotter } from "@/components/ui/Spotter";
import { getWorkoutOrigin } from "@/lib/workout-origin";
import { AccountNavItem } from "./AccountNavItem";
import { PrimaryNav } from "./PrimaryNav";
import { getThemeOption, ThemeMenuOptions } from "./ThemeMenuOptions";

function GuestThemeMenu() {
	const { theme } = useTheme();
	// Keep the trigger stable until the browser's stored preference is available.
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const { icon: Icon } = getThemeOption(mounted ? theme : undefined);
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
	const workoutOrigin = useLocation({
		select: (location) => getWorkoutOrigin(location.pathname),
	});
	return (
		<Link
			to="/workout"
			state={{ workoutOrigin }}
			className={`tempo-focus flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control bg-active-bg px-3 text-tempo-small text-active-fg hover:underline ${mobile ? "w-full" : "hidden md:flex"}`}
		>
			<Play className="size-4" aria-hidden="true" />
			Resume workout
		</Link>
	);
}

export function Header({
	signedIn,
	sessionUnknown = false,
	showResume,
}: {
	signedIn: boolean;
	/** Pending or failed check: show neither guest nor signed-in controls. */
	sessionUnknown?: boolean;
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
					{sessionUnknown ? null : signedIn ? (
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
