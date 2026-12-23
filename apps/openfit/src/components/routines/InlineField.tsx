import {
	type KeyboardEvent,
	type ReactNode,
	useId,
	useRef,
	useState,
} from "react";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Marks a field whose Escape reverts text, so an enclosing dialog stays open. */
export const UNCOMMITTED_ATTRIBUTE = "data-uncommitted";

export function hasUncommittedFocus(): boolean {
	return Boolean(document.activeElement?.closest(`[${UNCOMMITTED_ATTRIBUTE}]`));
}

/**
 * An always-visible labeled field that applies on blur or Enter (Ctrl/Cmd+Enter when
 * multiline). Escape reverts uncommitted text. A required field never applies blank text.
 */
export function InlineField({
	label,
	value,
	onCommit,
	announce,
	multiline = false,
	required = false,
	placeholder,
	className,
}: {
	label: string;
	value: string;
	onCommit: (value: string) => Promise<unknown>;
	announce: (message: string) => void;
	multiline?: boolean;
	required?: boolean;
	placeholder?: string;
	className?: string;
}): ReactNode {
	const id = useId();
	// The last text known to be saved: the source value, or a commit that hasn't refreshed it yet.
	const [saved, setSaved] = useState(value);
	const [draft, setDraft] = useState(value);
	const [source, setSource] = useState(value);
	// Commits still being saved, oldest first.
	const [saving, setSaving] = useState<{ text: string }[]>([]);
	// Commits are numbered so a late response can't replace a newer saved text.
	const commitCount = useRef(0);
	const newestSavedCommit = useRef(0);
	// What the field reverts to and compares edits against.
	const applied = saving.at(-1)?.text ?? saved;
	if (value !== source) {
		setSource(value);
		setSaved(value);
		// Text still being saved is the user's latest, even when it matches the old saved text.
		if (saving.length === 0 && draft === saved) setDraft(value);
	}
	const commit = () => {
		const proposed = draft.trim();
		if (required && !proposed) {
			setDraft(applied);
			announce(`${label} unchanged. Enter a name to rename it.`);
			return;
		}
		setDraft(proposed);
		if (proposed === applied) return;
		const entry = { text: proposed };
		commitCount.current += 1;
		const order = commitCount.current;
		setSaving((entries) => [...entries, entry]);
		onCommit(proposed).then(
			() => {
				if (order > newestSavedCommit.current) {
					newestSavedCommit.current = order;
					setSaved(proposed);
				}
				// A save also supersedes any older commit that hasn't settled.
				setSaving((entries) => entries.slice(entries.indexOf(entry) + 1));
				announce(`${label} updated.`);
			},
			(error: unknown) => {
				setSaving((entries) => entries.filter((item) => item !== entry));
				toast.error({
					title: `Couldn't update ${label.toLowerCase()}`,
					description: error instanceof Error ? error.message : undefined,
				});
			},
		);
	};
	const onKeyDown = (
		event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
	) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Escape") {
			if (draft !== applied) setDraft(applied);
			return;
		}
		if (
			event.key === "Enter" &&
			(!multiline || event.ctrlKey || event.metaKey)
		) {
			event.preventDefault();
			commit();
		}
	};
	const field = {
		id,
		value: draft,
		placeholder,
		onKeyDown,
		onBlur: commit,
		[UNCOMMITTED_ATTRIBUTE]: draft === applied ? undefined : "",
	};
	return (
		<div className={cn("grid min-w-0 gap-1", className)}>
			<label htmlFor={id} className="text-xs font-medium text-muted-foreground">
				{label}
			</label>
			{multiline ? (
				<Textarea
					{...field}
					rows={2}
					maxLength={1000}
					onChange={(event) => setDraft(event.target.value)}
					className="min-h-11 resize-y"
				/>
			) : (
				<Input
					{...field}
					maxLength={200}
					enterKeyHint="done"
					onChange={(event) => setDraft(event.target.value)}
					className="text-lg font-semibold md:pointer-fine:text-lg"
				/>
			)}
		</div>
	);
}
