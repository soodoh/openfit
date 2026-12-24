import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useCountdownTimer } from "@/hooks/use-countdown-timer";
import { formatRestSeconds } from "@/lib/rest-timer-storage";

const idle = new Date(0);
/** When a countdown of `seconds` ends, or `undefined` if no date is that late. */
const expiry = (seconds: number) => {
	const end = new Date(Date.now() + 1000 * seconds);
	return Number.isNaN(end.getTime()) ? undefined : end;
};

export function WorkoutTimer({
	getDuration,
	onTooLong,
	disabled,
}: {
	getDuration: () => number | undefined;
	/** The duration is too long to count down, so the timer didn't start. */
	onTooLong: () => void;
	disabled: boolean;
}) {
	const [started, setStarted] = useState(false);
	const timer = useCountdownTimer({ expiryTimestamp: idle, autoStart: false });
	const start = () => {
		if (timer.isRunning) {
			timer.pause();
		} else if (started && timer.totalSeconds > 0) {
			timer.start();
		} else {
			const seconds = getDuration();
			if (seconds === undefined) return;
			const end = expiry(seconds);
			if (!end) return onTooLong();
			setStarted(true);
			timer.restart(end, seconds > 0);
		}
	};
	const adjust = (delta: number) => {
		const seconds = Math.max(0, timer.totalSeconds + delta);
		const end = expiry(seconds);
		if (end) timer.restart(end, timer.isRunning && seconds > 0);
	};
	return (
		<div className="workout-set-extra flex flex-wrap items-center gap-2 text-sm">
			<Button
				type="button"
				variant="secondary"
				size="sm"
				disabled={disabled}
				onClick={start}
			>
				{timer.isRunning
					? "Pause set timer"
					: started && timer.totalSeconds > 0
						? "Resume set timer"
						: "Start set timer"}
			</Button>
			{started && (
				<>
					<span className="tempo-numeric">
						Set timer: {formatRestSeconds(timer.totalSeconds)}
					</span>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={disabled}
						aria-label="Decrease set timer by 10 seconds"
						onClick={() => adjust(-10)}
					>
						−10s
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={disabled}
						aria-label="Increase set timer by 10 seconds"
						onClick={() => adjust(10)}
					>
						+10s
					</Button>
				</>
			)}
		</div>
	);
}
