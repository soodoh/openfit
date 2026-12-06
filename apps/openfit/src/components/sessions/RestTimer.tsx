import { Check, Minus, Plus, Timer } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import type { WorkoutRest } from "@/hooks/use-workout-rest";
import {
	getNotificationPermission,
	requestNotificationPermission,
} from "@/lib/rest-timer-alerts";
import { formatRestSeconds } from "@/lib/rest-timer-storage";

const statusLabel = {
	ready: "Ready",
	running: "Running",
	paused: "Paused",
	done: "Rest done",
	skipped: "Skipped",
};

export function RestTimer({ rest }: { rest: WorkoutRest }) {
	const countdownId = useId();
	const [open, setOpen] = useState(false);
	const [seenCompletion, setSeenCompletion] = useState(0);
	const [permission, setPermission] = useState(getNotificationPermission);
	const changeOpen = (next: boolean) => {
		setSeenCompletion(rest.completion);
		setOpen(next);
	};
	const announce = rest.status === "done" && rest.completion !== seenCompletion;
	const status = statusLabel[rest.status];
	const time = formatRestSeconds(rest.seconds);
	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				<Button
					type="button"
					size="sm"
					variant="outline"
					aria-label={rest.status === "done" ? status : `Rest: ${status}`}
					aria-describedby={countdownId}
					className="min-h-11 w-40 justify-start gap-1.5 px-2 sm:w-44 sm:px-3"
				>
					{rest.status === "done" ? (
						<Check aria-hidden="true" />
					) : (
						<Timer aria-hidden="true" />
					)}
					<span>{rest.status === "done" ? status : `Rest · ${status}`}</span>
					<span
						id={countdownId}
						className="tempo-numeric ml-auto min-w-[4ch] text-right"
					>
						{time}
					</span>
				</Button>
			</DialogTrigger>
			<p className="sr-only" role="status" aria-live="polite">
				{!open && announce ? "Rest done" : ""}
			</p>
			<DialogContent className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>Rest timer</DialogTitle>
					<DialogDescription>Adjust the time between sets.</DialogDescription>
				</DialogHeader>
				<div className="rounded-inset bg-muted px-4 py-3">
					<p className="text-sm font-medium">{status}</p>
					<p className="text-tempo-metric tempo-numeric">{time}</p>
				</div>
				<p className="sr-only" role="status" aria-live="polite">
					{open && announce ? "Rest done" : ""}
				</p>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						size="sm"
						variant="outline"
						aria-label="Decrease rest timer by 10 seconds"
						onClick={() => rest.adjust(-10)}
					>
						<Minus />
						10s
					</Button>
					<Button type="button" size="sm" onClick={rest.toggle}>
						{rest.status === "running"
							? "Pause rest"
							: rest.status === "paused"
								? "Resume rest"
								: "Start rest"}
					</Button>
					<Button
						type="button"
						size="sm"
						variant="outline"
						aria-label="Increase rest timer by 10 seconds"
						onClick={() => rest.adjust(10)}
					>
						<Plus />
						10s
					</Button>
					<Button type="button" size="sm" variant="ghost" onClick={rest.reset}>
						Reset
					</Button>
					<Button
						type="button"
						size="sm"
						variant="ghost"
						onClick={() => {
							rest.skip();
							changeOpen(false);
						}}
					>
						Skip rest
					</Button>
				</div>
				<div className="flex flex-wrap gap-2 border-t pt-2">
					<Button
						type="button"
						size="sm"
						variant="ghost"
						aria-label="Mute rest timer alerts"
						aria-pressed={rest.muted}
						onClick={rest.toggleMute}
					>
						{rest.muted ? "Alerts muted" : "Alerts on"}
					</Button>
					{permission === "default" && (
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={async () =>
								setPermission(await requestNotificationPermission())
							}
						>
							Enable notifications
						</Button>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
