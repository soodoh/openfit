import { type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import { formatRestSeconds } from "@/lib/rest-timer-storage";
import { SetRestEditor } from "./SetRestEditor";

export function SetDetailsDialog({
	context,
	open,
	onOpenChange,
	busy,
	restSeconds,
	logged,
	saveRest,
	settings,
	actions,
}: {
	context: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	busy: boolean;
	restSeconds: number;
	logged: boolean;
	saveRest: (seconds: number) => Promise<unknown>;
	settings: ReactNode;
	actions: ReactNode;
}) {
	const [draft, setDraft] = useState<string>();
	const [error, setError] = useState<string>();
	const [saving, setSaving] = useState(false);
	const lock = useRef(false);
	const saved = restSeconds > 0 ? formatRestSeconds(restSeconds) : "";
	const changeOpen = (next: boolean) => {
		if (lock.current) return;
		setDraft(undefined);
		setError(undefined);
		onOpenChange(next);
	};
	const save = async (seconds: number) => {
		if (lock.current) return;
		lock.current = true;
		setSaving(true);
		setError(undefined);
		setDraft(seconds > 0 ? formatRestSeconds(seconds) : "");
		try {
			await saveRest(seconds);
			onOpenChange(false);
		} catch {
			setError("Couldn’t save the rest duration. Try again.");
		} finally {
			lock.current = false;
			setSaving(false);
		}
	};
	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				<Button
					type="button"
					size="sm"
					variant="ghost"
					disabled={busy}
					aria-label={`Details for ${context}`}
				>
					Details
				</Button>
			</DialogTrigger>
			<DialogContent
				mobile="tall"
				dirty={saving || (draft !== undefined && draft !== saved)}
				className="sm:max-w-sm"
			>
				<DialogHeader>
					<DialogTitle>Set details</DialogTitle>
					<DialogDescription>{context}</DialogDescription>
				</DialogHeader>
				<div className="flex flex-wrap items-center gap-2">{settings}</div>
				{logged ? (
					<p className="text-sm text-muted-foreground">
						{saved ? `Rest after set: ${saved}` : "No rest configured"}
					</p>
				) : (
					<SetRestEditor
						value={draft ?? saved}
						savedSeconds={restSeconds}
						pending={saving}
						error={error}
						onChange={setDraft}
						onSave={(seconds) => void save(seconds)}
					/>
				)}
				<div className="flex flex-wrap items-center gap-2 border-t pt-2">
					{actions}
				</div>
			</DialogContent>
		</Dialog>
	);
}
