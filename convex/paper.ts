import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

// ============================================================================
// PAPERS CRUD
// ============================================================================

/**
 * List all papers, optionally filtered by workspace
 */
export const listPapers = query({
    args: {
        workspaceId: v.optional(v.id("workspaces")),
    },
    handler: async (ctx, args) => {
        const workspaceId = args.workspaceId;
        if (workspaceId) {
            return await ctx.db
                .query("papers")
                .withIndex("workspace", (q) => q.eq("workspaceId", workspaceId))
                .order("desc")
                .collect();
        }
        // Return all papers if no workspace specified
        return await ctx.db.query("papers").order("desc").collect();
    },
});

/**
 * Get a specific paper by ID
 */
export const getPaper = query({
    args: {
        id: v.id("papers"),
    },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

// Keep old names for backwards compatibility during migration
export const listStructures = listPapers;
export const getStructure = getPaper;

/**
 * Generate a unique name for a new paper
 * Returns "untitled-paper", "untitled-paper-1", "untitled-paper-2", etc.
 */
async function generateUniqueName(
    ctx: any,
    workspaceId?: string
): Promise<string> {
    const baseName = "untitled-paper";

    // Get all existing papers to check names
    const existing = await ctx.db.query("papers").collect();

    const existingNames = new Set(existing.map((s: any) => s.name));

    if (!existingNames.has(baseName)) {
        return baseName;
    }

    // Find the next available number
    let counter = 1;
    while (existingNames.has(`${baseName}-${counter}`)) {
        counter++;
    }

    return `${baseName}-${counter}`;
}

/**
 * Create a new paper
 */
export const createPaper = mutation({
    args: {
        workspaceId: v.id("workspaces"),
        ownerId: v.id("users"),
        name: v.optional(v.string()),
        nodes: v.optional(v.any()),
        edges: v.optional(v.any()),
    },
    handler: async (ctx, args) => {
        const now = Date.now();

        // Generate unique name if not provided
        const name = args.name || (await generateUniqueName(ctx, args.workspaceId));

        const id = await ctx.db.insert("papers", {
            workspaceId: args.workspaceId,
            ownerId: args.ownerId,
            name,
            nodes: args.nodes || [],
            edges: args.edges || [],
            createdAt: now,
            updatedAt: now,
        });

        return { id, name };
    },
});

// Backwards compatible alias
export const createStructure = createPaper;

/**
 * Update an existing paper (auto-saves nodes/edges)
 */
export const updatePaper = mutation({
    args: {
        id: v.id("papers"),
        nodes: v.optional(v.any()),
        edges: v.optional(v.any()),
        name: v.optional(v.string()),
        thumbnail: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const existing = await ctx.db.get(args.id);
        if (!existing) {
            throw new Error(`Paper not found: ${args.id}`);
        }

        await ctx.db.patch(args.id, {
            ...(args.nodes !== undefined && { nodes: args.nodes }),
            ...(args.edges !== undefined && { edges: args.edges }),
            ...(args.name !== undefined && { name: args.name }),
            ...(args.thumbnail !== undefined && { thumbnail: args.thumbnail }),
            updatedAt: Date.now(),
        });

        return { success: true };
    },
});

// Backwards compatible alias
export const updateStructure = updatePaper;

/**
 * Delete a paper
 */
export const deletePaper = mutation({
    args: {
        id: v.id("papers"),
    },
    handler: async (ctx, args) => {
        await ctx.db.delete(args.id);
        return { success: true };
    },
});

// Backwards compatible alias
export const deleteStructure = deletePaper;

// ============================================================================
// MIGRATION UTILITIES
// ============================================================================

/**
 * Migrate a paper from localStorage format to Convex
 * Used for one-time migration of existing data
 */
export const migrateFromLocalStorage = mutation({
    args: {
        localStorageId: v.string(), // Original localStorage ID
        workspaceId: v.id("workspaces"),
        ownerId: v.id("users"),
        name: v.optional(v.string()),
        nodes: v.any(),
        edges: v.any(),
    },
    handler: async (ctx, args) => {
        const now = Date.now();

        // Generate unique name if not provided
        const name = args.name || (await generateUniqueName(ctx, args.workspaceId));

        const id = await ctx.db.insert("papers", {
            workspaceId: args.workspaceId,
            ownerId: args.ownerId,
            name,
            nodes: args.nodes,
            edges: args.edges,
            createdAt: now,
            updatedAt: now,
        });

        return {
            id,
            name,
            localStorageId: args.localStorageId,
        };
    },
});
