import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { SharedEntitiesView } from "./SharedEntitiesView";
import { UserTable } from "./UserTable";
export function AdminPage() {
	return (
		<div className="mx-auto w-full max-w-(--breakpoint-xl) px-4 pt-6 pb-8 sm:px-6 lg:px-8">
			<div className="mb-4">
				<h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Admin</h1>
				<p className="text-muted-foreground">
					Manage shared workout data and user roles.
				</p>
			</div>

			<Tabs defaultValue="entities" className="grid gap-4">
				<TabsList aria-label="Admin areas" className="w-fit">
					<TabsTrigger value="entities">Shared Entities</TabsTrigger>
					<TabsTrigger value="users">Users</TabsTrigger>
				</TabsList>

				<TabsContent value="entities" className="mt-0">
					<SharedEntitiesView />
				</TabsContent>

				<TabsContent value="users" className="mt-0">
					<UserTable />
				</TabsContent>
			</Tabs>
		</div>
	);
}

export default AdminPage;
