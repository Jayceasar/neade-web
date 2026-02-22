import { MutationCtx, mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";

export const findUserByEmail = async (ctx: MutationCtx, email: string) => {
  return ctx.db
    .query("users")
    .filter((q) => q.eq(q.field("email"), email))
    .first();
};

export const deleteCurrentUserCascade = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated call to delete user");
    }

    // Delete all workspaces owned by the user and their blocks
    const workspaces = await ctx.db
      .query("workspaces")
      .filter((q) => q.eq(q.field("ownerId"), userId))
      .collect();

    for (const ws of workspaces) {
      // Delete all blocks associated with this workspace
      const blocks = await ctx.db
        .query("blocks")
        .withIndex("workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();

      for (const block of blocks) {
        await ctx.db.delete(block._id);
      }

      // Delete the workspace itself
      await ctx.db.delete(ws._id);
    }

    // Delete auth sessions for the user
    const sessions = await ctx.db
      .query("authSessions")
      .filter((q) => q.eq(q.field("userId"), userId))
      .collect();
    for (const s of sessions) {
      await ctx.db.delete(s._id);
    }

    // Delete other auth-related tables if present
    const authTables = [
      "authAccounts",
      "authRefreshTokens",
      "authVerificationCodes",
      "authRateLimits",
    ] as const;
    for (const table of authTables) {
      try {
        const docs = await ctx.db
          .query(table)
          .filter((q) => q.eq(q.field("userId"), userId))
          .collect();
        for (const d of docs) {
          await ctx.db.delete(d._id);
        }
      } catch {
        // Table may not exist in customized schemas; ignore gracefully
      }
    }

    // Finally, delete the user document itself
    await ctx.db.delete(userId);

    return { deletedUserId: userId };
  },
});

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    return user ?? null;
  },
});
