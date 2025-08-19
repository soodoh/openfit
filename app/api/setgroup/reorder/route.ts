import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const { setGroupIds } = await request.json();
  const updatedSetGroups = await Promise.all(
    setGroupIds.map(async (id: number, index: number) => {
      return prisma.workoutSetGroup.update({
        where: { id },
        data: { order: index },
      });
    }),
  );

  return Response.json(updatedSetGroups);
}
