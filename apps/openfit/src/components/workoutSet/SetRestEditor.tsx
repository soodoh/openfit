import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	DurationInput,
	parseDurationToSeconds,
} from "@/components/ui/DurationInput";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Label } from "@/components/ui/Label";
import { formatRestSeconds } from "@/lib/rest-timer-storage";

const presets = [30, 60, 90, 120, 180];

export function SetRestEditor({
	value,
	onChange,
	onSave,
	onCancel,
	savedSeconds,
	pending = false,
	error,
}: {
	value: string;
	onChange: (value: string) => void;
	onSave: (seconds: number) => void;
	onCancel?: () => void;
	savedSeconds: number;
	pending?: boolean;
	error?: string;
}) {
	const id = useId();
	const [invalid, setInvalid] = useState(false);
	return (
		<form
			className="space-y-3"
			onSubmit={(event) => {
				event.preventDefault();
				if (pending) return;
				if (value === ":") {
					setInvalid(true);
					return;
				}
				onSave(parseDurationToSeconds(value) ?? 0);
			}}
		>
			<div className="space-y-1.5">
				<Label htmlFor={id}>Rest time (MM:ss)</Label>
				<DurationInput
					id={id}
					aria-label="Rest time"
					value={value}
					placeholder="1:30"
					className="tempo-touch-target h-9"
					aria-invalid={invalid || undefined}
					aria-describedby={invalid || error ? `${id}-feedback` : undefined}
					readOnly={pending}
					onChange={(next) => {
						setInvalid(false);
						onChange(next);
					}}
				/>
			</div>
			<div className="grid grid-cols-3 gap-1.5">
				{presets.map((seconds) => (
					<Button
						key={seconds}
						type="button"
						size="sm"
						disabled={pending}
						variant={savedSeconds === seconds ? "secondary" : "outline"}
						className="px-2 tempo-numeric"
						onClick={() => onSave(seconds)}
					>
						{formatRestSeconds(seconds)}
					</Button>
				))}
				<Button
					type="button"
					size="sm"
					disabled={pending}
					variant="ghost"
					onClick={() => onSave(0)}
				>
					Clear rest
				</Button>
			</div>
			<InlineFeedback
				id={`${id}-feedback`}
				error
				message={invalid ? "Enter a rest duration." : error}
			/>
			<div className="flex justify-end gap-2 border-t pt-2">
				{onCancel && (
					<Button type="button" variant="ghost" size="sm" onClick={onCancel}>
						Cancel
					</Button>
				)}
				<Button type="submit" size="sm" aria-disabled={pending}>
					{pending ? "Saving…" : "Save rest"}
				</Button>
			</div>
		</form>
	);
}
