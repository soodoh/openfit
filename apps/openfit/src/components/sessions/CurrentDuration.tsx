import dayjs from "dayjs";
import { type ReactNode, useEffect, useState } from "react";

const pad = (value: number) => String(value).padStart(2, "0");
/** Elapsed time as H:mm:ss, counting total hours past a day. */
const getTimestamp = (startTime: string) => {
	const seconds = Math.max(0, Math.floor(dayjs().diff(startTime) / 1000));
	const hours = Math.floor(seconds / 3600);
	return `${hours}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
};
export const CurrentDuration = ({
	startTime,
	compact = false,
}: {
	startTime: string;
	compact?: boolean;
}): ReactNode => {
	const [durationString, setDuration] = useState<string>(
		getTimestamp(startTime),
	);
	useEffect(() => {
		const timeout = setInterval(() => {
			setDuration(getTimestamp(startTime));
		}, 1000);
		return () => clearInterval(timeout);
	}, [startTime]);
	// Split the duration into parts for styling
	const parts = durationString.split(":");
	const segments = [
		{ id: "hours", value: parts[0] },
		{ id: "minutes", value: parts[1] },
		{ id: "seconds", value: parts[2] },
	].filter(
		(
			segment,
		): segment is {
			id: string;
			value: string;
		} => segment.value !== undefined,
	);
	if (compact) {
		return (
			<div className="flex items-center gap-1.5">
				<span
					className="size-1.5 shrink-0 rounded-full bg-active-fg"
					aria-hidden="true"
				/>
				<span className="text-sm font-semibold tempo-numeric tracking-tight">
					{segments.map((segment) => (
						<span key={segment.id}>
							{segment.id !== "hours" && (
								<span className="text-muted-foreground/60 mx-0.5">:</span>
							)}
							<span>{segment.value}</span>
						</span>
					))}
				</span>
			</div>
		);
	}
	return (
		<div>
			<div className="flex items-center gap-1.5 mb-0.5">
				<span
					className="size-1.5 shrink-0 rounded-full bg-active-fg"
					aria-hidden="true"
				/>
				<p className="text-xs text-muted-foreground">Duration</p>
			</div>
			<p
				role="timer"
				aria-label="Elapsed workout time"
				className="text-base font-bold tempo-numeric tracking-tight"
			>
				{segments.map((segment) => (
					<span key={segment.id}>
						{segment.id !== "hours" && (
							<span className="text-muted-foreground/60 mx-0.5">:</span>
						)}
						<span>{segment.value}</span>
					</span>
				))}
			</p>
		</div>
	);
};
export default CurrentDuration;
