import {
	Check,
	Minus,
	Pause,
	Play,
	Plus,
	RotateCcw,
	Timer,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import {
	calculateBarbellPlates,
	DEFAULT_BAR_WEIGHT,
	type PlateUnit,
} from "../../lib/plate-calculator";
import {
	type ClockState,
	duration,
	fieldError,
	type Group,
	idleClock,
	remainingAt,
	type SetRow,
	startClock,
} from "./fixture";

export function useNow() {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const id = window.setInterval(() => setNow(Date.now()), 500);
		return () => window.clearInterval(id);
	}, []);
	return now;
}

function parseRest(value: string) {
	if (/^\d+$/.test(value)) return Number(value);
	if (/^\d+:[0-5]\d$/.test(value)) {
		const [minutes, seconds] = value.split(":").map(Number);
		return minutes * 60 + seconds;
	}
	return undefined;
}

function formText(form: FormData, name: string) {
	return String(form.get(name) ?? "").trim();
}

export function RestControls({
	clock,
	change,
	close,
	complete,
}: {
	clock: ClockState;
	change: (clock: ClockState) => void;
	close: () => void;
	complete?: () => void;
}) {
	const remaining = remainingAt(clock, useNow());
	const active = Boolean(clock.end && remaining);
	const ended = Boolean(clock.end && !remaining);
	const [muted, setMuted] = useState(false);
	function adjust(delta: number) {
		const next = Math.max(0, remaining + delta);
		change({
			remaining: next,
			end: active ? Date.now() + next * 1000 : null,
			total: Math.max(10, (clock.total || 90) + delta),
		});
	}
	return (
		<>
			<div className="panel-body timer-panel">
				<div className={`timer-readout ${ended ? "tint-done" : ""}`}>
					<Timer size={22} aria-hidden="true" />{" "}
					<strong className="digits">{duration(remaining)}</strong>
					<span>
						{ended
							? complete
								? "Time’s up"
								: "Rest complete"
							: active
								? "Remaining"
								: remaining
									? "Paused"
									: "Ready to start"}
					</span>
					<progress
						aria-label={
							complete ? "Timed set remaining" : "Rest time remaining"
						}
						value={remaining}
						max={Math.max(1, clock.total, remaining)}
					/>
				</div>
				<div className="timer-controls">
					<button
						type="button"
						className="control"
						onClick={() => adjust(-10)}
						disabled={!remaining}
					>
						<Minus size={17} aria-hidden="true" /> 10s
					</button>
					<button
						type="button"
						className="control primary"
						onClick={() =>
							active
								? change({ ...clock, remaining, end: null })
								: change({
										...startClock(remaining || clock.total || 90),
										total: clock.total || 90,
									})
						}
					>
						{active ? (
							<Pause size={18} aria-hidden="true" />
						) : (
							<Play size={18} aria-hidden="true" />
						)}{" "}
						{active ? "Pause" : remaining ? "Resume" : "Start"}
					</button>
					<button type="button" className="control" onClick={() => adjust(10)}>
						<Plus size={17} aria-hidden="true" /> 10s
					</button>
				</div>
				{!complete && (
					<div className="timer-controls">
						<button
							type="button"
							className="control ghost"
							onClick={() =>
								change({
									remaining: clock.total || 90,
									end: null,
									total: clock.total || 90,
								})
							}
						>
							<RotateCcw size={17} aria-hidden="true" /> Reset
						</button>
						<button
							type="button"
							className="control ghost"
							aria-pressed={muted}
							onClick={() => setMuted(!muted)}
						>
							{muted ? "Sound muted" : "Sound on"}
						</button>
					</div>
				)}
			</div>
			<div className="panel-actions">
				<button type="button" className="control" onClick={close}>
					Close
				</button>
				{complete ? (
					<button type="button" className="control primary" onClick={complete}>
						Complete timed set
					</button>
				) : (
					<button
						type="button"
						className="control"
						onClick={() => {
							change(idleClock);
							close();
						}}
					>
						Skip rest
					</button>
				)}
			</div>
		</>
	);
}

export function PlatesForm({ row }: { row: SetRow }) {
	const [unit, setUnit] = useState<PlateUnit>(row.weightUnit);
	const [target, setTarget] = useState(row.load);
	const [bar, setBar] = useState(String(DEFAULT_BAR_WEIGHT[unit]));
	const result = calculateBarbellPlates({
		targetWeight: Number(target.replace(",", ".")),
		barWeight: Number(bar.replace(",", ".")),
		unit,
	});
	const valid = !fieldError(target, "load") && !fieldError(bar, "load");
	return (
		<div className="panel-body">
			<p>Calculate plates per side without changing the logged set.</p>
			<div className="form-grid">
				<label className="stack">
					Target weight
					<input
						value={target}
						inputMode="decimal"
						onChange={(event) => setTarget(event.target.value)}
					/>
				</label>
				<label className="stack">
					Bar weight
					<input
						value={bar}
						inputMode="decimal"
						onChange={(event) => setBar(event.target.value)}
					/>
				</label>
			</div>
			<label className="stack">
				Weight units
				<select
					value={unit}
					onChange={(event) => {
						const next = event.target.value as PlateUnit;
						setUnit(next);
						setBar(String(DEFAULT_BAR_WEIGHT[next]));
					}}
				>
					<option value="lbs">Pounds (lbs)</option>
					<option value="kg">Kilograms (kg)</option>
				</select>
			</label>
			<div className="plate-output" aria-live="polite">
				{!valid ? (
					<p className="error">Enter a valid target and bar weight.</p>
				) : result.belowBarWeight ? (
					<p className="error">Target is below the bar weight.</p>
				) : (
					<>
						<strong>Plates per side</strong>
						<div className="plate-stack digits">
							{result.platesPerSide.length ? (
								result.platesPerSide.map(({ weight, count }) => (
									<span className="status tint-active" key={weight}>
										{count} × {weight} {unit}
									</span>
								))
							) : (
								<span>No plates needed</span>
							)}
						</div>
						<p className="digits">
							Loaded bar:{" "}
							<strong>
								{result.achievableWeight} {unit}
							</strong>
							{!result.isExact && ` · ${result.remainder} ${unit} below target`}
						</p>
					</>
				)}
			</div>
		</div>
	);
}

export function BulkForm({
	group,
	save,
	close,
	dirty,
}: {
	group: Group;
	save: (patch: Partial<SetRow>) => void;
	close: () => void;
	dirty: () => void;
}) {
	const [error, setError] = useState("");
	const logged = group.rows.filter((row) => row.done).length;
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		const load = formText(data, "load"),
			amount = formText(data, "amount"),
			rest = formText(data, "rest");
		const weightUnit = formText(data, "weightUnit"),
			repUnit = formText(data, "repUnit");
		const restSeconds = parseRest(rest);
		const error =
			(load && fieldError(load, "load")) ||
			(amount && fieldError(amount, "amount")) ||
			(rest && restSeconds === undefined && "Enter rest as seconds or MM:SS.");
		if (error || ![load, amount, rest, weightUnit, repUnit].some(Boolean)) {
			setError(error || "Choose at least one change.");
			return;
		}
		save({
			...(load && { load }),
			...(amount && { amount }),
			...(restSeconds !== undefined && { rest: restSeconds }),
			...(weightUnit && { weightUnit: weightUnit as SetRow["weightUnit"] }),
			...(repUnit && { repUnit: repUnit as SetRow["repUnit"] }),
		});
	};
	return (
		<form onSubmit={submit} onChange={dirty}>
			<div className="panel-body">
				<p>
					<strong>
						{group.name} · {group.rows.length} sets
					</strong>
				</p>
				<p>
					Changes apply to the entire group
					{logged > 0 &&
						`, including ${logged} logged ${logged === 1 ? "set" : "sets"}`}
					. Blank fields stay unchanged.
				</p>
				<div className="form-grid">
					<label className="stack">
						Weight
						<input name="load" inputMode="decimal" placeholder="Unchanged" />
					</label>
					<label className="stack">
						Weight unit
						<select name="weightUnit">
							<option value="">Unchanged</option>
							<option value="lbs">lbs</option>
							<option value="kg">kg</option>
						</select>
					</label>
					<label className="stack">
						Reps / time
						<input name="amount" inputMode="numeric" placeholder="Unchanged" />
					</label>
					<label className="stack">
						Rep unit
						<select name="repUnit">
							<option value="">Unchanged</option>
							<option value="reps">reps</option>
							<option value="sec">sec</option>
						</select>
					</label>
				</div>
				<label className="stack">
					Rest (MM:SS)
					<input name="rest" placeholder="Unchanged" />
				</label>
				{error && (
					<p className="error" role="alert">
						{error}
					</p>
				)}
			</div>
			<div className="panel-actions">
				<button type="button" className="control" onClick={close}>
					Cancel
				</button>
				<button type="submit" className="control primary">
					Update {group.rows.length} sets
				</button>
			</div>
		</form>
	);
}

export function SetForm({
	row,
	editFields,
	save,
	close,
	dirty,
}: {
	row: SetRow;
	editFields: boolean;
	save: (patch: Partial<SetRow>) => void;
	close: () => void;
	dirty: () => void;
}) {
	const [error, setError] = useState("");
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		const load = editFields ? formText(data, "load") : row.load;
		const amount = editFields ? formText(data, "amount") : row.amount;
		const rest = parseRest(formText(data, "rest"));
		const msg =
			(editFields &&
				(fieldError(load, "load") || fieldError(amount, "amount"))) ||
			(rest === undefined && "Enter rest as seconds or MM:SS.");
		if (msg) {
			setError(msg);
			return;
		}
		save({
			load,
			amount,
			rest,
			weightUnit: formText(data, "weightUnit") as SetRow["weightUnit"],
			repUnit: formText(data, "repUnit") as SetRow["repUnit"],
			type: formText(data, "type") as SetRow["type"],
			rpe: Number(formText(data, "rpe")) || undefined,
		});
	};
	return (
		<form onSubmit={submit} onChange={dirty}>
			<div className="panel-body">
				<p>
					<strong>
						{row.exercise} · Set {row.round}
					</strong>
					{row.done && " · Logged"}
				</p>
				{row.previous && <p className="digits">Previous: {row.previous}</p>}
				{row.done ? (
					<p>Unmark this set before editing its values.</p>
				) : (
					<>
						{editFields && (
							<div className="form-grid">
								<label className="stack">
									Weight
									<input
										name="load"
										defaultValue={row.load}
										inputMode="decimal"
									/>
								</label>
								<label className="stack">
									Reps / time
									<input
										name="amount"
										defaultValue={row.amount}
										inputMode="numeric"
									/>
								</label>
							</div>
						)}
						<div className="form-grid">
							<label className="stack">
								Weight unit
								<select name="weightUnit" defaultValue={row.weightUnit}>
									<option value="lbs">lbs</option>
									<option value="kg">kg</option>
								</select>
							</label>
							<label className="stack">
								Rep unit
								<select name="repUnit" defaultValue={row.repUnit}>
									<option value="reps">reps</option>
									<option value="sec">sec</option>
								</select>
							</label>
							<label className="stack">
								Set type
								<select name="type" defaultValue={row.type}>
									<option>Working</option>
									<option>Warm-up</option>
								</select>
							</label>
							<label className="stack">
								RPE
								<select name="rpe" defaultValue={row.rpe ?? ""}>
									<option value="">Not set</option>
									{[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((n) => (
										<option key={n}>{n}</option>
									))}
								</select>
							</label>
						</div>
						<label className="stack">
							Rest after set (MM:SS)
							<input name="rest" defaultValue={duration(row.rest)} />
						</label>
					</>
				)}
				{error && (
					<p className="error" role="alert">
						{error}
					</p>
				)}
			</div>
			<div className="panel-actions">
				<button type="button" className="control" onClick={close}>
					{row.done ? "Close" : "Cancel"}
				</button>
				{!row.done && (
					<button type="submit" className="control primary">
						Save set
					</button>
				)}
			</div>
		</form>
	);
}

export function FinishForm({
	groups,
	count,
	logged,
	elapsed,
	notes,
	dirty,
	close,
	finish,
}: {
	groups: Group[];
	count: number;
	logged: number;
	elapsed: string;
	notes: string;
	dirty: () => void;
	close: () => void;
	finish: (notes: string) => void;
}) {
	const volume = new Map<string, number>();
	for (const row of groups.flatMap((group) => group.rows)) {
		const qty = Number(row.amount) * Number(row.load.replace(",", "."));
		if (row.done && qty > 0)
			volume.set(row.weightUnit, (volume.get(row.weightUnit) ?? 0) + qty);
	}
	const [rating, setRating] = useState(0);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				finish(formText(new FormData(event.currentTarget), "notes"));
			}}
			onChange={dirty}
		>
			<div className="panel-body">
				<dl className="summary digits">
					<div>
						<dt>Elapsed</dt>
						<dd>{elapsed}</dd>
					</div>
					<div>
						<dt>Sets</dt>
						<dd>
							{logged}/{count}
						</dd>
					</div>
					<div>
						<dt>Volume</dt>
						<dd>
							{[...volume.entries()]
								.map(
									([unit, value]) => `${value.toLocaleString("en-US")} ${unit}`,
								)
								.join(" · ") || "—"}
						</dd>
					</div>
				</dl>
				{logged < count && (
					<p className="warning">
						{count - logged} {count - logged === 1 ? "set is" : "sets are"} not
						marked complete. You can still finish.
					</p>
				)}
				<fieldset>
					<legend>
						How did it feel? <span>Optional</span>
					</legend>
					<div className="rating">
						{[1, 2, 3, 4, 5].map((n) => (
							<button
								type="button"
								className={`control ${rating === n ? "tint-active" : ""}`}
								aria-label={`Rating ${n} of 5`}
								aria-pressed={rating === n}
								key={n}
								onClick={() => {
									setRating(rating === n ? 0 : n);
									dirty();
								}}
							>
								{n}
							</button>
						))}
					</div>
				</fieldset>
				<label className="stack">
					Notes
					<textarea name="notes" defaultValue={notes} rows={3} />
				</label>
				<label className="check-field">
					<input type="checkbox" name="sync" /> Update the routine template with
					these changes
				</label>
			</div>
			<div className="panel-actions">
				<button type="button" className="control" onClick={close}>
					Keep logging
				</button>
				<button type="submit" className="control primary">
					<Check size={18} aria-hidden="true" /> Finish workout
				</button>
			</div>
		</form>
	);
}
