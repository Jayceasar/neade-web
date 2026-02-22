import { v } from "convex/values";
import { query } from "./_generated/server";

export const getFirstBrandByWorkspace = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const brandBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "brand"),
      )
      .first();
    return brandBlock ?? null;
  },
});

export const getBrandDebrief = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const brandDebrief = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "brandDebrief"),
      )
      .first();
    return brandDebrief ?? null;
  },
});
