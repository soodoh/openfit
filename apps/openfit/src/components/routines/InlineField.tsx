import {
	type KeyboardEvent,
	type ReactNode,
	type Ref,
	useId,
	useState,
} from "react";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { useOverlappingSaves } from "@/hooks/use-overlapping-saves";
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
	ref,
}: {
	label: string;
	value: string;
	onCommit: (value: string) => Promise<unknown>;
	announce: (message: string) => void;
	multiline?: boolean;
	required?: boolean;
	placeholder?: string;
	className?: string;
	/** The input of a single-line field. */
	ref?: Ref<HTMLInputElement>;
}): ReactNode {
	const id = useId();
	const { latest, isSaving, submit } = useOverlappingSaves({
		source: value,
		save: onCommit,
		onSaved: () => announce(`${label} updated.`),
		onError: (error) =>
			toast.error({
				title: `Couldn't update ${label.toLowerCase()}`,
				description: error instanceof Error ? error.message : undefined,
			}),
	});
	const [draft, setDraft] = useState(value);
	const [shownValue, setShownValue] = useState(value);
	if (value !== shownValue) {
		setShownValue(value);
		// In this pass `latest` still belongs to the old value, so a match means no edit. Text
		// still being saved is the user's latest, even when it matches the old saved text.
		if (!isSaving && draft === latest) setDraft(value);
	}
	const commit = () => {
		const proposed = draft.trim();
		if (required && !proposed) {
			setDraft(latest);
			announce(`${label} unchanged. Enter a name to rename it.`);
			return;
		}
		setDraft(proposed);
		if (proposed !== latest) submit(proposed);
	};
	const onKeyDown = (
		event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
	) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Escape") {
			if (draft !== latest) setDraft(latest);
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
		[UNCOMMITTED_ATTRIBUTE]: draft === latest ? undefined : "",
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
					ref={ref}
					maxLength={200}
					enterKeyHint="done"
					onChange={(event) => setDraft(event.target.value)}
					className="text-lg font-semibold md:pointer-fine:text-lg"
				/>
			)}
		</div>
	);
}
