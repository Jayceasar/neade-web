import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

// ============================================================================
// PAPER THREADS CRUD
// ============================================================================

/**
 * List all threads, optionally filtered by workspace
 */
export const listThreads = query({
    args: {
        workspaceId: v.optional(v.id("workspaces")),
    },
    handler: async (ctx, args) => {
        const workspaceId = args.workspaceId;
        if (workspaceId) {
            return await ctx.db
                .query("threads")
                .withIndex("workspace", (q) => q.eq("workspaceId", workspaceId))
                .order("desc")
                .collect();
        }
        // Return all threads if no workspace specified
        return await ctx.db.query("threads").order("desc").collect();
    },
});

/**
 * Get a specific thread by ID
 */
export const getThread = query({
    args: {
        id: v.id("threads"),
    },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

/**
 * Create a new thread definition
 */
export const createThread = mutation({
    args: {
        workspaceId: v.id("workspaces"),
        ownerId: v.id("users"),
        name: v.string(),
        description: v.optional(v.string()),
        internalNodes: v.any(),
        internalEdges: v.any(),
        outputNodeId: v.string(),
        exposedInputs: v.any(),
        outputType: v.string(),
        collectionId: v.optional(v.string()),
        brandId: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const now = Date.now();

        const id = await ctx.db.insert("threads", {
            workspaceId: args.workspaceId,
            ownerId: args.ownerId,
            name: args.name,
            description: args.description,
            version: 1,
            internalNodes: args.internalNodes,
            internalEdges: args.internalEdges,
            outputNodeId: args.outputNodeId,
            exposedInputs: args.exposedInputs,
            outputType: args.outputType,
            collectionId: args.collectionId,
            brandId: args.brandId,
            analytics: {
                usageCount: 0,
                instantiationCount: 0,
                createdAt: now,
                lastUsedAt: now,
            },
            createdAt: now,
            updatedAt: now,
        });

        return { id, version: 1 };
    },
});

/**
 * Update a thread definition (increments version)
 */
export const updateThread = mutation({
    args: {
        id: v.id("threads"),
        name: v.optional(v.string()),
        description: v.optional(v.string()),
        internalNodes: v.optional(v.any()),
        internalEdges: v.optional(v.any()),
        outputNodeId: v.optional(v.string()),
        exposedInputs: v.optional(v.any()),
        outputType: v.optional(v.string()),
        collectionId: v.optional(v.string()),
        brandId: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const existing = await ctx.db.get(args.id);
        if (!existing) {
            throw new Error(`Thread not found: ${args.id}`);
        }

        const newVersion = existing.version + 1;

        await ctx.db.patch(args.id, {
            ...(args.name !== undefined && { name: args.name }),
            ...(args.description !== undefined && { description: args.description }),
            ...(args.internalNodes !== undefined && {
                internalNodes: args.internalNodes,
            }),
            ...(args.internalEdges !== undefined && {
                internalEdges: args.internalEdges,
            }),
            ...(args.outputNodeId !== undefined && {
                outputNodeId: args.outputNodeId,
            }),
            ...(args.exposedInputs !== undefined && {
                exposedInputs: args.exposedInputs,
            }),
            ...(args.outputType !== undefined && { outputType: args.outputType }),
            ...(args.collectionId !== undefined && {
                collectionId: args.collectionId,
            }),
            ...(args.brandId !== undefined && { brandId: args.brandId }),
            version: newVersion,
            updatedAt: Date.now(),
        });

        return { success: true, version: newVersion };
    },
});

/**
 * Delete a thread
 */
export const deleteThread = mutation({
    args: {
        id: v.id("threads"),
    },
    handler: async (ctx, args) => {
        await ctx.db.delete(args.id);
        return { success: true };
    },
});

/**
 * Increment usage analytics when a thread is instantiated
 */
export const recordThreadInstantiation = mutation({
    args: {
        id: v.id("threads"),
    },
    handler: async (ctx, args) => {
        const existing = await ctx.db.get(args.id);
        if (!existing) {
            throw new Error(`Thread not found: ${args.id}`);
        }

        const analytics = existing.analytics || {
            usageCount: 0,
            instantiationCount: 0,
            createdAt: Date.now(),
        };

        await ctx.db.patch(args.id, {
            analytics: {
                ...analytics,
                usageCount: analytics.usageCount + 1,
                instantiationCount: analytics.instantiationCount + 1,
                lastUsedAt: Date.now(),
            },
        });

        return { success: true };
    },
});

// ============================================================================
// MIGRATION UTILITIES
// ============================================================================

/**
 * Migrate a thread from localStorage format to Convex
 */
export const migrateFromLocalStorage = mutation({
    args: {
        localStorageId: v.string(),
        workspaceId: v.id("workspaces"),
        ownerId: v.id("users"),
        name: v.string(),
        description: v.optional(v.string()),
        version: v.number(),
        internalNodes: v.any(),
        internalEdges: v.any(),
        outputNodeId: v.string(),
        exposedInputs: v.any(),
        outputType: v.string(),
        collectionId: v.optional(v.string()),
        brandId: v.optional(v.string()),
        analytics: v.optional(v.any()),
        createdAt: v.number(),
        updatedAt: v.number(),
    },
    handler: async (ctx, args) => {
        const id = await ctx.db.insert("threads", {
            workspaceId: args.workspaceId,
            ownerId: args.ownerId,
            name: args.name,
            description: args.description,
            version: args.version,
            internalNodes: args.internalNodes,
            internalEdges: args.internalEdges,
            outputNodeId: args.outputNodeId,
            exposedInputs: args.exposedInputs,
            outputType: args.outputType,
            collectionId: args.collectionId,
            brandId: args.brandId,
            analytics: args.analytics || {
                usageCount: 0,
                instantiationCount: 0,
                createdAt: args.createdAt,
                lastUsedAt: args.updatedAt,
            },
            createdAt: args.createdAt,
            updatedAt: args.updatedAt,
        });

        return {
            id,
            localStorageId: args.localStorageId,
        };
    },
});
