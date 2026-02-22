import { v } from "convex/values";
import { internalQuery, internalMutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

// ============================================================================
// BRAND FOCUS TYPES
// ============================================================================

export interface BrandFocusData {
    objective: string;
    context: string;
    impactAreas: string[];
    status: "active" | "completed";
    metadata: {
        createdBy: Id<"users">;
        startDate: number;
        endDate?: number;
        relatedCampaigns?: string[];
    };
}

// ============================================================================
// QUERIES
// ============================================================================

/**
 * Get all active brand focuses for a workspace
 */
export const getActiveBrandFocuses = query({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        const focuses = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "brandFocus")
            )
            .collect();

        // Filter to only active focuses
        const activeFocuses = focuses.filter(
            (focus) => focus.data?.status === "active"
        );

        return activeFocuses.map((focus) => ({
            _id: focus._id,
            objective: focus.data?.objective,
            context: focus.data?.context,
            impactAreas: focus.data?.impactAreas || [],
            startDate: focus.data?.metadata?.startDate,
            createdBy: focus.data?.metadata?.createdBy,
            relatedCampaigns: focus.data?.metadata?.relatedCampaigns || [],
        }));
    },
});

/**
 * Get all brand focuses (active + completed) with history
 */
export const getBrandFocusHistory = query({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        const focuses = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "brandFocus")
            )
            .collect();

        return focuses.map((focus) => ({
            _id: focus._id,
            objective: focus.data?.objective,
            context: focus.data?.context,
            impactAreas: focus.data?.impactAreas || [],
            status: focus.data?.status,
            startDate: focus.data?.metadata?.startDate,
            endDate: focus.data?.metadata?.endDate,
            createdBy: focus.data?.metadata?.createdBy,
            relatedCampaigns: focus.data?.metadata?.relatedCampaigns || [],
        }));
    },
});

/**
 * Internal query to get active brand focuses (for use in agents)
 */
export const getActiveBrandFocuses_internal = internalQuery({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        const focuses = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "brandFocus")
            )
            .collect();

        // Filter to only active focuses
        const activeFocuses = focuses.filter(
            (focus) => focus.data?.status === "active"
        );

        return activeFocuses.map((focus) => ({
            _id: focus._id,
            objective: focus.data?.objective,
            context: focus.data?.context,
            impactAreas: focus.data?.impactAreas || [],
            startDate: focus.data?.metadata?.startDate,
            createdBy: focus.data?.metadata?.createdBy,
            relatedCampaigns: focus.data?.metadata?.relatedCampaigns || [],
        }));
    },
});

// ============================================================================
// MUTATIONS
// ============================================================================

/**
 * Create a new brand focus entry
 */
export const createBrandFocus_internal = internalMutation({
    args: {
        workspaceId: v.id("workspaces"),
        userId: v.id("users"),
        objective: v.string(),
        context: v.string(),
        impactAreas: v.array(v.string()),
        relatedCampaigns: v.optional(v.array(v.string())),
    },
    handler: async (ctx, args) => {
        const now = Date.now();

        const focusId = await ctx.db.insert("blocks", {
            workspaceId: args.workspaceId,
            type: "brandFocus",
            name: args.objective, // Use objective as name for easy searching
            createdAt: now,
            data: {
                objective: args.objective,
                context: args.context,
                impactAreas: args.impactAreas,
                status: "active",
                metadata: {
                    createdBy: args.userId,
                    startDate: now,
                    relatedCampaigns: args.relatedCampaigns || [],
                },
            },
        });

        return focusId;
    },
});

/**
 * Update brand focus status (active -> completed)
 */
export const updateBrandFocusStatus_internal = internalMutation({
    args: {
        focusId: v.id("blocks"),
        status: v.union(v.literal("active"), v.literal("completed")),
    },
    handler: async (ctx, args) => {
        const focus = await ctx.db.get(args.focusId);

        if (!focus || focus.type !== "brandFocus") {
            throw new Error("Brand focus not found");
        }

        const updatedData = {
            ...focus.data,
            status: args.status,
        };

        // If completing, set endDate
        if (args.status === "completed" && !focus.data?.metadata?.endDate) {
            updatedData.metadata = {
                ...focus.data?.metadata,
                endDate: Date.now(),
            };
        }

        await ctx.db.patch(args.focusId, {
            data: updatedData,
        });

        return args.focusId;
    },
});

/**
 * Delete a brand focus entry
 */
export const deleteBrandFocus_internal = internalMutation({
    args: {
        focusId: v.id("blocks"),
    },
    handler: async (ctx, args) => {
        const focus = await ctx.db.get(args.focusId);

        if (!focus || focus.type !== "brandFocus") {
            throw new Error("Brand focus not found");
        }

        await ctx.db.delete(args.focusId);

        return { success: true };
    },
});
