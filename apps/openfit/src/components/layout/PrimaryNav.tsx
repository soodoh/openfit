import { Link } from "@tanstack/react-router";
import { Dumbbell, House, ListChecks, NotebookPen } from "lucide-react";

const destinations = [
	{ to: "/", label: "Dashboard", icon: House },
	{ to: "/routines", label: "Routines", icon: ListChecks },
	{ to: "/exercises", label: "Exercises", icon: Dumbbell },
	{ to: "/logs", label: "Logs", icon: NotebookPen },
] as const;

export function PrimaryNav({ placement }: { placement: "top" | "bottom" }) {
	const isBottom = placement === "bottom";
	return (
		<nav
			aria-label="Primary"
			className={
				isBottom
					? "grid h-(--shell-tab-row) grid-cols-4 items-center gap-1 px-2"
					: "ml-5 hidden items-center gap-1 md:flex lg:ml-8 lg:gap-2"
			}
		>
			{destinations.map(({ to, label, icon: Icon }) => (
				<Link
					key={to}
					to={to}
					activeOptions={{ exact: to === "/", includeSearch: false }}
					className={`tempo-focus flex min-h-11 items-center justify-center rounded-control text-muted-foreground hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-bold aria-[current=page]:text-accent-foreground ${
						isBottom
							? "flex-col gap-0.5 px-1 py-1 text-tempo-caption"
							: "px-3 text-tempo-small"
					}`}
				>
					{isBottom && <Icon aria-hidden="true" className="size-5" />}
					{label}
				</Link>
			))}
		</nav>
	);
}
