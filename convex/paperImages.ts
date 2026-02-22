import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

// ============================================================================
// PAPER IMAGES - File Storage
// ============================================================================

/**
 * Generate an upload URL for client-side image upload
 */
export const generateUploadUrl = mutation({
    args: {},
    handler: async (ctx) => {
        return await ctx.storage.generateUploadUrl();
    },
});

/**
 * Save image metadata after upload
 */
export const saveImage = mutation({
    args: {
        workspaceId: v.optional(v.id("workspaces")),
        paperId: v.optional(v.id("papers")),
        storageId: v.id("_storage"),
        filename: v.string(),
        mimeType: v.string(),
        sizeBytes: v.number(),
        isCompressed: v.boolean(),
        originalSizeBytes: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        const id = await ctx.db.insert("paperImages", {
            workspaceId: args.workspaceId,
            paperId: args.paperId,
            storageId: args.storageId,
            filename: args.filename,
            mimeType: args.mimeType,
            sizeBytes: args.sizeBytes,
            isCompressed: args.isCompressed,
            originalSizeBytes: args.originalSizeBytes,
            createdAt: Date.now(),
        });

        // Get the URL for immediate use
        const url = await ctx.storage.getUrl(args.storageId);

        return { id, url };
    },
});

/**
 * Get the URL for an image by its record ID
 */
export const getImageUrl = query({
    args: {
        id: v.id("paperImages"),
    },
    handler: async (ctx, args) => {
        const image = await ctx.db.get(args.id);
        if (!image) {
            return null;
        }
        return await ctx.storage.getUrl(image.storageId);
    },
});

/**
 * Get the URL for an image directly by storage ID
 */
export const getImageUrlByStorageId = query({
    args: {
        storageId: v.id("_storage"),
    },
    handler: async (ctx, args) => {
        return await ctx.storage.getUrl(args.storageId);
    },
});

/**
 * List all images for a paper
 */
export const listImagesByPaper = query({
    args: {
        paperId: v.id("papers"),
    },
    handler: async (ctx, args) => {
        const images = await ctx.db
            .query("paperImages")
            .withIndex("paper", (q) => q.eq("paperId", args.paperId))
            .collect();

        // Attach URLs to each image
        const imagesWithUrls = await Promise.all(
            images.map(async (image) => ({
                ...image,
                url: await ctx.storage.getUrl(image.storageId),
            }))
        );

        return imagesWithUrls;
    },
});

// Backwards compatible alias
export const listImagesByStructure = listImagesByPaper;

/**
 * Delete an image and its storage
 */
export const deleteImage = mutation({
    args: {
        id: v.id("paperImages"),
    },
    handler: async (ctx, args) => {
        const image = await ctx.db.get(args.id);
        if (!image) {
            throw new Error(`Image not found: ${args.id}`);
        }

        // Delete from storage first
        await ctx.storage.delete(image.storageId);

        // Then delete the metadata record
        await ctx.db.delete(args.id);

        return { success: true };
    },
});

/**
 * Delete all images for a paper (cleanup when paper is deleted)
 */
export const deleteImagesByPaper = mutation({
    args: {
        paperId: v.id("papers"),
    },
    handler: async (ctx, args) => {
        const images = await ctx.db
            .query("paperImages")
            .withIndex("paper", (q) => q.eq("paperId", args.paperId))
            .collect();

        for (const image of images) {
            await ctx.storage.delete(image.storageId);
            await ctx.db.delete(image._id);
        }

        return { deletedCount: images.length };
    },
});

// Backwards compatible alias
export const deleteImagesByStructure = deleteImagesByPaper;
