import { v } from "convex/values";
import { mutation, query, QueryCtx, MutationCtx, action } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Check if user is a member of the workspace
 */
async function isWorkspaceMember(
    ctx: QueryCtx | MutationCtx,
    userId: Id<"users">,
    workspaceId: Id<"workspaces">
): Promise<boolean> {
    const membership = await ctx.db
        .query("workspaceMembers")
        .withIndex("workspace_user", (q) =>
            q.eq("workspaceId", workspaceId).eq("userId", userId)
        )
        .first();
    return !!membership;
}

/**
 * Assert user is a member of the workspace, throw if not
 */
async function assertWorkspaceMember(
    ctx: QueryCtx | MutationCtx,
    userId: Id<"users">,
    workspaceId: Id<"workspaces">
): Promise<void> {
    const isMember = await isWorkspaceMember(ctx, userId, workspaceId);
    if (!isMember) {
        throw new Error("Not authorized: not a workspace member");
    }
}

// ============================================================================
// QUERIES
// ============================================================================

/**
 * List all chats for the current workspace, ordered by most recent
 * Only returns chats if user is a member of the workspace
 */
export const listChats = query({
    args: { workspaceId: v.id("workspaces") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) return [];

        // Check workspace membership
        const isMember = await isWorkspaceMember(ctx, userId, args.workspaceId);
        if (!isMember) return [];

        const chats = await ctx.db
            .query("chats")
            .withIndex("workspace_updated", (q) =>
                q.eq("workspaceId", args.workspaceId)
            )
            .order("desc")
            .collect();

        return chats;
    },
});

/**
 * Get a single chat by ID
 * Only returns chat if user is a member of the chat's workspace
 */
export const getChat = query({
    args: { chatId: v.id("chats") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) return null;

        const chat = await ctx.db.get(args.chatId);
        if (!chat) return null;

        // Check workspace membership
        const isMember = await isWorkspaceMember(ctx, userId, chat.workspaceId);
        if (!isMember) return null;

        return chat;
    },
});

/**
 * Get all messages for a chat, ordered by creation time
 * Only returns messages if user is a member of the chat's workspace
 */
export const getMessages = query({
    args: { chatId: v.id("chats") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) return [];

        const chat = await ctx.db.get(args.chatId);
        if (!chat) return [];

        // Check workspace membership
        const isMember = await isWorkspaceMember(ctx, userId, chat.workspaceId);
        if (!isMember) return [];

        const messages = await ctx.db
            .query("chatMessages")
            .withIndex("chat_created", (q) => q.eq("chatId", args.chatId))
            .order("asc")
            .collect();

        return messages;
    },
});

// ============================================================================
// MUTATIONS
// ============================================================================

/**
 * Create a new chat
 * Only allowed if user is a member of the workspace
 */
export const createChat = mutation({
    args: { workspaceId: v.id("workspaces") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        // Check workspace membership
        await assertWorkspaceMember(ctx, userId, args.workspaceId);

        const now = Date.now();
        const chatId = await ctx.db.insert("chats", {
            workspaceId: args.workspaceId,
            userId,
            createdAt: now,
            updatedAt: now,
        });

        return chatId;
    },
});

/**
 * Send a message in a chat
 * Only allowed if user is a member of the chat's workspace
 */
export const sendMessage = mutation({
    args: {
        chatId: v.id("chats"),
        content: v.string(),
        mentions: v.optional(
            v.array(
                v.object({
                    type: v.string(),
                    label: v.string(),
                })
            )
        ),
        useStreaming: v.optional(v.boolean()), // If true, don't schedule agent (streaming will handle it)
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const chat = await ctx.db.get(args.chatId);
        if (!chat) throw new Error("Chat not found");

        // Check workspace membership
        await assertWorkspaceMember(ctx, userId, chat.workspaceId);

        const now = Date.now();

        // Create the user message
        const messageId = await ctx.db.insert("chatMessages", {
            chatId: args.chatId,
            role: "user",
            content: args.content,
            mentions: args.mentions,
            createdAt: now,
        });

        // Update chat's updatedAt timestamp
        await ctx.db.patch(args.chatId, { updatedAt: now });

        // Auto-generate title from first message if not set
        if (!chat.title && args.content.length > 0) {
            const title =
                args.content.length > 50
                    ? args.content.substring(0, 47) + "..."
                    : args.content;
            await ctx.db.patch(args.chatId, { title });
        }

        // If using streaming, just set isProcessing and return - streaming endpoint will handle the rest
        if (args.useStreaming) {
            await ctx.db.patch(args.chatId, { isProcessing: true, lastError: undefined });
            return messageId;
        }

        // Otherwise, schedule the AI agent to process the message (non-streaming)
        await ctx.scheduler.runAfter(0, internal.chatAgent.processMessage, {
            chatId: args.chatId,
            messageId,
            workspaceId: chat.workspaceId,
        });

        return messageId;
    },
});

/**
 * Add an assistant response to a chat
 * Only allowed if user is a member of the chat's workspace
 */
export const addAssistantMessage = mutation({
    args: {
        chatId: v.id("chats"),
        content: v.string(),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const chat = await ctx.db.get(args.chatId);
        if (!chat) throw new Error("Chat not found");

        // Check workspace membership
        await assertWorkspaceMember(ctx, userId, chat.workspaceId);

        const now = Date.now();

        const messageId = await ctx.db.insert("chatMessages", {
            chatId: args.chatId,
            role: "assistant",
            content: args.content,
            createdAt: now,
        });

        await ctx.db.patch(args.chatId, { updatedAt: now });

        return messageId;
    },
});

/**
 * Save a streamed assistant message (called after streaming completes)
 */
export const saveStreamedMessage = mutation({
    args: {
        chatId: v.id("chats"),
        content: v.string(),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const chat = await ctx.db.get(args.chatId);
        if (!chat) throw new Error("Chat not found");

        // Check workspace membership
        await assertWorkspaceMember(ctx, userId, chat.workspaceId);

        const now = Date.now();

        const messageId = await ctx.db.insert("chatMessages", {
            chatId: args.chatId,
            role: "assistant",
            content: args.content,
            createdAt: now,
        });

        // Clear processing state
        await ctx.db.patch(args.chatId, {
            updatedAt: now,
            isProcessing: false,
            lastError: undefined,
        });

        return messageId;
    },
});

/**
 * Retry the last message (after an error)
 * Clears the error state and retriggers the agent
 */
export const retryLastMessage = mutation({
    args: {
        chatId: v.id("chats"),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const chat = await ctx.db.get(args.chatId);
        if (!chat) throw new Error("Chat not found");

        // Check workspace membership
        await assertWorkspaceMember(ctx, userId, chat.workspaceId);

        // Get the last user message
        const messages = await ctx.db
            .query("chatMessages")
            .withIndex("chat_created", (q) => q.eq("chatId", args.chatId))
            .order("desc")
            .collect();

        const lastUserMessage = messages.find((m) => m.role === "user");
        if (!lastUserMessage) {
            throw new Error("No user message to retry");
        }

        // Clear error state
        await ctx.db.patch(args.chatId, {
            lastError: undefined,
            isProcessing: true,
        });

        // Trigger agent processing again
        await ctx.scheduler.runAfter(0, internal.chatAgent.processMessage, {
            chatId: args.chatId,
            messageId: lastUserMessage._id,
            workspaceId: chat.workspaceId,
        });
    },
});

/**
 * Update a chat's title
 * Only allowed if user is a member of the chat's workspace
 */
export const updateChatTitle = mutation({
    args: {
        chatId: v.id("chats"),
        title: v.string(),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const chat = await ctx.db.get(args.chatId);
        if (!chat) throw new Error("Chat not found");

        // Check workspace membership
        await assertWorkspaceMember(ctx, userId, chat.workspaceId);

        await ctx.db.patch(args.chatId, {
            title: args.title,
            updatedAt: Date.now(),
        });
    },
});

/**
 * Delete a chat and all its messages
 * Only allowed if user is a member of the chat's workspace
 */
export const deleteChat = mutation({
    args: { chatId: v.id("chats") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const chat = await ctx.db.get(args.chatId);
        if (!chat) throw new Error("Chat not found");

        // Check workspace membership
        await assertWorkspaceMember(ctx, userId, chat.workspaceId);

        // Delete all messages in the chat
        const messages = await ctx.db
            .query("chatMessages")
            .withIndex("chat", (q) => q.eq("chatId", args.chatId))
            .collect();

        for (const message of messages) {
            await ctx.db.delete(message._id);
        }

        // Delete the chat
        await ctx.db.delete(args.chatId);
    },
});
