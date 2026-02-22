import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";

export const provisionWorkspace = internalMutation({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    // Fetch the user to get their name for the workspace
    const user = await ctx.db.get(args.userId);
    const userName = user?.name?.split(" ")?.[0] || "";

    // Create a personalized workspace name
    // Handle possessive correctly: "Julius's Workspace" vs "James' Workspace"
    let workspaceName: string;
    if (userName) {
      const possessive = userName.endsWith("s") ? `${userName}'` : `${userName}'s`;
      workspaceName = `${possessive} Workspace`;
    } else {
      workspaceName = "My Workspace";
    }

    const workspaceId = await ctx.db.insert("workspaces", {
      ownerId: args.userId,
      name: workspaceName,
      createdAt: Date.now(),
      onboarded: false,
    });

    // Add the creator as an owner member so they appear in the team list
    await ctx.db.insert("workspaceMembers", {
      workspaceId,
      userId: args.userId,
      role: "owner",
      joinedAt: Date.now(),
    });

    await ctx.db.patch(args.userId, { currentWorkspace: workspaceId });

    const now = Date.now();

    // Create the main brand block (this will be the parent for onboarding blocks)
    const brandId = await ctx.db.insert("blocks", {
      workspaceId,
      type: "brand",
      data: {
        name: "Default Brand",
      },
      createdAt: now,
    });

    // Create other default blocks
    const calendarId = await ctx.db.insert("blocks", {
      workspaceId,
      type: "calendar",
      data: {
        name: "Default Calendar",
      },
      createdAt: now,
    });

    const templateId = await ctx.db.insert("blocks", {
      workspaceId,
      type: "template",
      data: {
        name: "Default Template",
      },
      createdAt: now,
    });

    const chatId = await ctx.db.insert("blocks", {
      workspaceId,
      type: "chat",
      data: {
        title: "Getting Started",
      },
      createdAt: now,
    });

    const assetId = await ctx.db.insert("blocks", {
      workspaceId,
      type: "asset",
      data: {
        type: "image",
        url: undefined,
      },
      createdAt: now,
    });

    const creativeId = await ctx.db.insert("blocks", {
      workspaceId,
      type: "creative",
      data: {
        type: "template",
        name: "Default Creative",
      },
      createdAt: now,
    });

    // create dates
    const currentYear = new Date().getFullYear();
    await ctx.runMutation(internal.blocks.ensureCalendarStructure_internal, {
      workspaceId,
      year: currentYear,
    });

    return {
      workspaceId,
      brandId,
      calendarId,
      templateId,
      chatId,
      assetId,
      creativeId,
    };
  },
});

export const getWorkspaceById = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);

    if (!workspace) {
      return null;
    }

    return workspace;
  },
});

export const getCurrentWorkspace = query({
  args: {},
  handler: async (ctx, _args) => {
    // Reference unused args to satisfy linting rules
    void _args;
    const userId = await getAuthUserId(ctx);

    if (!userId) {
      return null;
    }

    const user = await ctx.db.get(userId);

    if (!user) {
      return null;
    }

    // Return the user's current workspace if set
    if (user.currentWorkspace) {
      const workspace = await ctx.db.get(user.currentWorkspace);
      if (workspace) {
        return workspace;
      }
    }

    // Fallback: return the first workspace owned by the user
    const ownedWorkspace = await ctx.db
      .query("workspaces")
      .filter((q) => q.eq(q.field("ownerId"), userId))
      .first();

    if (ownedWorkspace) {
      return ownedWorkspace;
    }

    return null;
  },
});

export const setWorkspaceOnboarded = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    onboarded: v.boolean(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.workspaceId, { onboarded: args.onboarded });
    return { workspaceId: args.workspaceId, onboarded: args.onboarded };
  },
});

/**
 * List all workspaces the current user has access to (owned + member of)
 */
export const listUserWorkspaces = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }

    // Get workspaces owned by user
    const ownedWorkspaces = await ctx.db
      .query("workspaces")
      .withIndex("owner", (q) => q.eq("ownerId", userId))
      .collect();

    // Get workspaces user is a member of
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("user", (q) => q.eq("userId", userId))
      .collect();

    const memberWorkspaceIds = memberships.map((m) => m.workspaceId);

    // Fetch member workspaces (excluding already owned ones)
    const ownedIds = new Set(ownedWorkspaces.map((w) => w._id));
    const memberWorkspaces = await Promise.all(
      memberWorkspaceIds
        .filter((id) => !ownedIds.has(id))
        .map((id) => ctx.db.get(id))
    );

    // Combine and filter nulls
    const allWorkspaces = [
      ...ownedWorkspaces.map((w) => ({ ...w, role: "owner" as const })),
      ...memberWorkspaces
        .filter((w): w is NonNullable<typeof w> => w !== null)
        .map((w) => {
          const membership = memberships.find((m) => m.workspaceId === w._id);
          return { ...w, role: (membership?.role || "member") as string };
        }),
    ];

    return allWorkspaces;
  },
});

/**
 * Create a new workspace for the current user
 */
export const createWorkspace = mutation({
  args: {
    name: v.optional(v.string()),
    switchToNew: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated: Cannot create workspace");
    }

    const workspaceName = args.name?.trim() || "New Workspace";

    const workspaceId = await ctx.db.insert("workspaces", {
      ownerId: userId,
      name: workspaceName,
      createdAt: Date.now(),
      onboarded: false,
    });

    // Add creator as owner member
    await ctx.db.insert("workspaceMembers", {
      workspaceId,
      userId,
      role: "owner",
      joinedAt: Date.now(),
    });

    // Optionally switch to the new workspace immediately
    if (args.switchToNew) {
      await ctx.db.patch(userId, { currentWorkspace: workspaceId });
    }

    return { workspaceId };
  },
});

/**
 * Switch to a different workspace
 */
export const switchWorkspace = mutation({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated: Cannot switch workspace");
    }

    // Verify the workspace exists
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new Error("Workspace not found");
    }

    // Verify the user owns this workspace or is a member
    const isOwner = workspace.ownerId === userId;
    const membership = await ctx.db
      .query("workspaceMembers")
      .withIndex("workspace_user", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("userId", userId)
      )
      .first();

    if (!isOwner && !membership) {
      throw new Error("Unauthorized: You do not have access to this workspace");
    }

    // Update the user's current workspace
    await ctx.db.patch(userId, { currentWorkspace: args.workspaceId });

    return workspace;
  },
});

