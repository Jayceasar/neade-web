import { MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";

export async function provisionWorkspaceForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<Id<"workspaces">> {
  const workspaceId = await ctx.db.insert("workspaces", {
    name: "Default Workspace",
    ownerId: userId,
    createdAt: Date.now(),
  });

  await ctx.db.patch(userId, { currentWorkspace: workspaceId });

  return workspaceId;
}
