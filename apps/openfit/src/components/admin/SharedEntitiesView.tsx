import { useId, useState } from "react";
import { Label } from "@/components/ui/Label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { ExerciseTable } from "./ExerciseTable";
import { LookupTable } from "./LookupTable";

const lookups = [
	{
		value: "equipment",
		label: "Equipment",
		title: "Equipment",
		singularTitle: "Equipment",
		description: "Manage equipment names used by shared exercises.",
		lookupType: "equipment",
	},
	{
		value: "muscles",
		label: "Muscles",
		title: "Muscle Groups",
		singularTitle: "Muscle Group",
		description: "Manage muscle names used by shared exercises.",
		lookupType: "muscleGroups",
	},
	{
		value: "categories",
		label: "Categories",
		title: "Categories",
		singularTitle: "Category",
		description: "Manage exercise categories.",
		lookupType: "categories",
	},
	{
		value: "weightUnits",
		label: "Weight Units",
		title: "Weight Units",
		singularTitle: "Weight Unit",
		description: "Manage available weight units.",
		lookupType: "weightUnits",
	},
	{
		value: "repUnits",
		label: "Rep Units",
		title: "Repetition Units",
		singularTitle: "Repetition Unit",
		description: "Manage available repetition units.",
		lookupType: "repetitionUnits",
	},
] as const;
const collections = [
	{ value: "exercises", label: "Exercises" },
	...lookups,
] as const;

/** A sidebar where it fits and a labeled collection picker on narrow screens. */
export function SharedEntitiesView() {
	const id = useId();
	const [collection, setCollection] = useState("exercises");
	return (
		<Tabs
			value={collection}
			onValueChange={setCollection}
			orientation="vertical"
			className="grid gap-4 lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start"
		>
			<TabsList
				aria-label="Shared entity types"
				className="hidden h-fit flex-col items-stretch lg:flex"
			>
				{collections.map(({ value, label }) => (
					<TabsTrigger key={value} value={value} className="justify-start">
						{label}
					</TabsTrigger>
				))}
			</TabsList>
			<div className="grid gap-1 lg:hidden">
				<Label htmlFor={`${id}-collection`}>Collection</Label>
				<Select value={collection} onValueChange={setCollection}>
					<SelectTrigger id={`${id}-collection`}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{collections.map(({ value, label }) => (
							<SelectItem key={value} value={value}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			<div className="min-w-0">
				<TabsContent value="exercises" className="mt-0">
					<ExerciseTable />
				</TabsContent>
				{lookups.map(
					({ value, title, singularTitle, description, lookupType }) => (
						<TabsContent key={value} value={value} className="mt-0">
							<LookupTable
								title={title}
								singularTitle={singularTitle}
								description={description}
								lookupType={lookupType}
							/>
						</TabsContent>
					),
				)}
			</div>
		</Tabs>
	);
}

export default SharedEntitiesView;
