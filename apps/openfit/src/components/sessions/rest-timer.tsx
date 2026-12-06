import dayjs from "dayjs";
import {
	Bell,
	Minus,
	Pause,
	Play,
	Plus,
	RotateCcw,
	Timer,
	Volume2,
	VolumeX,
	X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { CountdownTimer } from "@/hooks";
import {
	getNotificationPermission,
	requestNotificationPermission,
} from "@/lib/rest-timer-alerts";
import { formatRestSeconds } from "@/lib/rest-timer-storage";

export const RestTimer = ({
	open,
	setOpen,
	totalSeconds,
	setTotalSeconds,
	timer,
	isMuted,
	onToggleMute,
	onTimerStateChange,
}: {
	open: boolean;
	setOpen: (isOpen: boolean) => void;
	totalSeconds: number;
	setTotalSeconds: (seconds: number) => void;
	timer: CountdownTimer;
	isMuted?: boolean;
	onToggleMute?: () => void;
	onTimerStateChange?: (state: {
		endTimeMs: number | null;
		totalSeconds: number;
	}) => void;
}): ReactNode => {
	const {
		isRunning,
		totalSeconds: remainingSeconds,
		start,
		pause,
		restart,
	} = timer;
	const [uncontrolledMuted, setUncontrolledMuted] = useState(false);
	const [notificationPermission, setNotificationPermission] = useState<
		NotificationPermission | "unsupported"
	>(() => getNotificationPermission());
	const effectiveMuted = isMuted ?? uncontrolledMuted;
	const handleToggleMute = () => {
		if (onToggleMute) {
			onToggleMute();
		} else {
			setUncontrolledMuted((prev) => !prev);
		}
	};
	const handleEnableNotifications = async () => {
		const permission = await requestNotificationPermission();
		setNotificationPermission(permission);
	};
	const percentage =
		totalSeconds > 0 ? (remainingSeconds / totalSeconds) * 100 : 0;
	const circumference = 2 * Math.PI * 45;
	return (
		<>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="sm:max-w-sm p-0 overflow-hidden">
					<DialogHeader className="px-6 pt-6 pb-4 bg-linear-to-br from-primary/10 via-transparent to-accent/5">
						<DialogTitle className="flex items-center gap-2">
							<Timer className="h-5 w-5 text-primary" />
							Rest Timer
						</DialogTitle>
					</DialogHeader>

					<div className="px-6 py-8">
						<div className="relative flex justify-center items-center">
							{/* Background circle */}
							<svg
								className="w-52 h-52 transform -rotate-90"
								viewBox="0 0 100 100"
								aria-hidden="true"
							>
								<circle
									cx="50"
									cy="50"
									r="45"
									stroke="currentColor"
									strokeWidth="3"
									fill="none"
									className="text-muted/30"
								/>
								<circle
									cx="50"
									cy="50"
									r="45"
									stroke="currentColor"
									strokeWidth="3"
									fill="none"
									strokeDasharray={circumference}
									strokeDashoffset={circumference * (1 - percentage / 100)}
									className="text-primary transition-all duration-1000 ease-linear"
									strokeLinecap="round"
								/>
							</svg>

							{/* Timer content */}
							<div className="absolute inset-0 flex flex-col items-center justify-center">
								<p className="text-tempo-metric lining-nums tabular-nums">
									{formatRestSeconds(remainingSeconds)}
								</p>
								<p className="text-sm text-muted-foreground mt-1">
									{isRunning ? "remaining" : "paused"}
								</p>
							</div>
						</div>

						{/* Controls */}
						<div className="flex items-center justify-center gap-3 mt-6">
							<Button
								size="icon"
								variant="outline"
								className="h-12 w-12 rounded-full"
								aria-label="Decrease rest timer by 10 seconds"
								onClick={() => {
									const nextTotal = Math.max(10, totalSeconds - 10);
									const nextRemaining = Math.max(0, remainingSeconds - 10);
									const nextExpiry = dayjs()
										.add(nextRemaining, "seconds")
										.toDate();
									setTotalSeconds(nextTotal);
									restart(nextExpiry, isRunning);
									onTimerStateChange?.({
										endTimeMs:
											isRunning && nextRemaining > 0
												? nextExpiry.getTime()
												: null,
										totalSeconds: nextTotal,
									});
								}}
							>
								<Minus className="h-5 w-5" />
							</Button>

							<Button
								size="icon"
								className="h-16 w-16 rounded-full"
								aria-label={isRunning ? "Pause rest timer" : "Start rest timer"}
								onClick={() => {
									if (isRunning) {
										pause();
										onTimerStateChange?.({
											endTimeMs: null,
											totalSeconds,
										});
									} else {
										start();
										onTimerStateChange?.({
											endTimeMs:
												remainingSeconds > 0
													? dayjs().add(remainingSeconds, "seconds").valueOf()
													: null,
											totalSeconds,
										});
									}
								}}
							>
								{isRunning ? (
									<Pause className="h-6 w-6" />
								) : (
									<Play className="h-6 w-6 ml-0.5" />
								)}
							</Button>

							<Button
								size="icon"
								variant="outline"
								className="h-12 w-12 rounded-full"
								aria-label="Increase rest timer by 10 seconds"
								onClick={() => {
									const nextTotal = totalSeconds + 10;
									const nextRemaining = remainingSeconds + 10;
									const nextExpiry = dayjs()
										.add(nextRemaining, "seconds")
										.toDate();
									setTotalSeconds(nextTotal);
									restart(nextExpiry, isRunning);
									onTimerStateChange?.({
										endTimeMs: isRunning ? nextExpiry.getTime() : null,
										totalSeconds: nextTotal,
									});
								}}
							>
								<Plus className="h-5 w-5" />
							</Button>
						</div>

						{/* Quick actions */}
						<div className="flex items-center justify-center gap-2 mt-6">
							<Button
								size="sm"
								variant="ghost"
								className="text-muted-foreground"
								aria-label="Reset rest timer"
								onClick={() => {
									restart(dayjs().add(totalSeconds, "seconds").toDate(), false);
									onTimerStateChange?.({
										endTimeMs: null,
										totalSeconds,
									});
								}}
							>
								<RotateCcw className="h-4 w-4 mr-1.5" />
								Reset
							</Button>
							<Button
								size="sm"
								variant="ghost"
								className="text-muted-foreground"
								aria-label="Skip rest timer"
								onClick={() => {
									setOpen(false);
									restart(dayjs().add(totalSeconds, "seconds").toDate(), false);
									onTimerStateChange?.({
										endTimeMs: null,
										totalSeconds,
									});
								}}
							>
								<X className="h-4 w-4 mr-1.5" />
								Skip
							</Button>
						</div>

						{/* Alert controls */}
						<div className="flex items-center justify-center flex-wrap gap-2 mt-4 pt-4 border-t border-border/50">
							<Button
								type="button"
								size="sm"
								variant="ghost"
								className="text-muted-foreground"
								aria-label={
									effectiveMuted
										? "Unmute rest timer alerts"
										: "Mute rest timer alerts"
								}
								aria-pressed={effectiveMuted}
								onClick={handleToggleMute}
							>
								{effectiveMuted ? (
									<>
										<VolumeX className="h-4 w-4 mr-1.5" />
										Muted
									</>
								) : (
									<>
										<Volume2 className="h-4 w-4 mr-1.5" />
										Sound on
									</>
								)}
							</Button>
							{notificationPermission === "default" && (
								<Button
									type="button"
									size="sm"
									variant="ghost"
									className="text-muted-foreground"
									onClick={() => void handleEnableNotifications()}
								>
									<Bell className="h-4 w-4 mr-1.5" />
									Enable notifications
								</Button>
							)}
						</div>
					</div>
				</DialogContent>
			</Dialog>

			{/* Floating timer button */}
			<button
				type="button"
				onClick={() => setOpen(!open)}
				aria-label="Toggle rest timer"
				className="flex items-center gap-2 h-9 px-3 rounded-full bg-card border shadow-xs hover:shadow-md transition-shadow"
			>
				<Timer className="h-4 w-4 text-muted-foreground" />
				{remainingSeconds > 0 && (
					<span className="text-sm font-medium lining-nums tabular-nums">
						{formatRestSeconds(remainingSeconds)}
					</span>
				)}
				{isRunning && remainingSeconds > 0 && (
					<span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
				)}
			</button>
		</>
	);
};

export default RestTimer;
