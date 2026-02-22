import { GoogleGenAI, Type } from "@google/genai";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal, api } from "./_generated/api";


// ============================================================================
// CONSTANTS
// ============================================================================
const GEMINI_MODEL = "gemini-3-flash-preview";

// ============================================================================
// TYPES
// ============================================================================

interface ChatMessage {
    role: "user" | "assistant" | "system";
    content: string;
}

interface MentionContext {
    type: string;
    label: string;
    data: unknown;
}

// ============================================================================
// TOOL DEFINITIONS FOR GEMINI
// ============================================================================

export const chatAgentTools = [
    {
        name: "get_content_range",
        description: `Get social media content and posts for a time range. Use this for ANY content queries including:
- Single days: @today, @tomorrow, @yesterday, or specific dates
- Weeks: this_week, last_week, next_week, last_two_weeks
- Months: this_month, last_month, next_month
- Quarters: this_quarter, last_quarter
- Years: this_year, last_year
- Custom ranges: specify start and end dates

NOTE: Results are limited to 7 days max to prevent overwhelming context. Use specific date ranges for older content.`,
        parameters: {
            type: Type.OBJECT,
            properties: {
                range_type: {
                    type: Type.STRING,
                    description: `The type of range to query. Options:
- 'today', 'tomorrow', 'yesterday' for single days
- 'this_week', 'last_week', 'next_week', 'last_two_weeks' for weeks
- 'this_month', 'last_month', 'next_month' for months
- 'this_quarter', 'last_quarter' for quarters
- 'this_year', 'last_year' for years
- 'specific_day' when querying a single specific date
- 'custom' for custom date ranges`,
                },
                specific_date: {
                    type: Type.STRING,
                    description: "For 'specific_day' range_type: the date in format 'DD Month YYYY' (e.g., '15 January 2026')",
                },
                start_date: {
                    type: Type.STRING,
                    description: "For 'custom' range_type: start date in format 'DD Month YYYY'",
                },
                end_date: {
                    type: Type.STRING,
                    description: "For 'custom' range_type: end date in format 'DD Month YYYY'",
                },
                limit: {
                    type: Type.NUMBER,
                    description: "Maximum number of days to return (default: 7, max: 30). Use for large ranges.",
                },
            },
            required: ["range_type"],
        },
    },
    {
        name: "list_threads",
        description: "List available paper threads (reusable design templates) in the workspace. Use when user mentions @designer or asks about available designs/templates.",
        parameters: {
            type: Type.OBJECT,
            properties: {
                filter: {
                    type: Type.STRING,
                    description: "Optional filter to search threads by name",
                },
            },
        },
    },
    {
        name: "get_brand_info",
        description: "Get the brand debrief and company information. Use when user needs context about the brand, company, or positioning.",
        parameters: {
            type: Type.OBJECT,
            properties: {},
        },
    },
    {
        name: "list_social_posts",
        description: "List recent social media posts for a channel. Use when user mentions @social or asks about posts.",
        parameters: {
            type: Type.OBJECT,
            properties: {
                channel: {
                    type: Type.STRING,
                    description: "The social media channel: twitter, linkedin, facebook, instagram, or 'all'",
                },
                limit: {
                    type: Type.NUMBER,
                    description: "Maximum number of posts to return (default 20, max 50)",
                },
            },
        },
    },
    {
        name: "modify_content",
        description: `Modify social media content. Use this for ANY content changes including:
- Update: Edit existing posts or day plans
- Delete: Remove posts
- Regenerate: AI rewrite with instructions
- Create: Add new posts to a day/channel`,
        parameters: {
            type: Type.OBJECT,
            properties: {
                action: {
                    type: Type.STRING,
                    description: "The action to perform: 'update', 'delete', 'regenerate', or 'create'",
                },
                content_type: {
                    type: Type.STRING,
                    description: "Type of content: 'post' or 'day_plan'",
                },
                content_id: {
                    type: Type.STRING,
                    description: "The ID of the content to modify (required for update/delete/regenerate)",
                },
                // For update
                new_post_text: {
                    type: Type.STRING,
                    description: "For update action: the new post text",
                },
                new_hashtags: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: "For update action: new hashtags array",
                },
                new_day_plan_content: {
                    type: Type.STRING,
                    description: "For update action on day_plan: the new content/general message",
                },
                new_marketing_rationale: {
                    type: Type.STRING,
                    description: "For update action on day_plan: the new marketing rationale",
                },
                // For regenerate
                regenerate_instructions: {
                    type: Type.STRING,
                    description: "For regenerate action: instructions for the AI (e.g., 'make it more professional', 'add emojis')",
                },
                // For create
                day: {
                    type: Type.STRING,
                    description: "For create action: the day to add content to (format: 'DD Month YYYY')",
                },
                channel: {
                    type: Type.STRING,
                    description: "For create action: the channel to create the post for (twitter, linkedin, etc.)",
                },
                post_text: {
                    type: Type.STRING,
                    description: "For create action: the post content",
                },
                hashtags: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: "For create action: hashtags for the post",
                },
            },
            required: ["action", "content_type"],
        },
    },
    // NOTE: update_brand_focus tool removed for MVP simplification
    {
        name: "create_design",
        description: `Create a social media graphic design. Use when user asks to:
- Create/design a post, graphic, image, or visual
- Make an Instagram/Twitter/LinkedIn/Facebook post
- Design marketing materials or social content
Returns 2 design variations for the user to choose from.`,
        parameters: {
            type: Type.OBJECT,
            properties: {
                type: {
                    type: Type.STRING,
                    description: "The type of design: 'post' (standard square/rectangular), 'story' (vertical 9:16), 'banner' (wide horizontal), or 'carousel' (multi-slide post)",
                },
                platform: {
                    type: Type.STRING,
                    description: "The target platform: 'instagram', 'twitter', 'linkedin', 'facebook', or 'all' for a general design",
                },
                description: {
                    type: Type.STRING,
                    description: "Detailed description of what the design should contain, include: main message, any text to include, visual elements wanted, mood/style preferences",
                },
                style: {
                    type: Type.STRING,
                    description: "Optional style preference: 'minimal', 'bold', 'colorful', 'professional', 'playful', 'elegant', 'modern', etc.",
                },
            },
            required: ["type", "platform", "description"],
        },
    },
];

// ============================================================================
// INTERNAL QUERIES FOR CONTEXT RESOLUTION
// ============================================================================

/**
 * Helper: Format date as "D Month YYYY" (e.g., "4 January 2026")
 */
function formatDateString(date: Date): string {
    return `${date.getDate()} ${date.toLocaleString("default", { month: "long" })} ${date.getFullYear()}`;
}

/**
 * Helper: Calculate date range based on range_type
 */
function calculateDateRange(rangeType: string, specificDate?: string, startDate?: string, endDate?: string): { start: Date; end: Date } {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (rangeType) {
        case "today":
            return { start: today, end: today };
        case "tomorrow": {
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            return { start: tomorrow, end: tomorrow };
        }
        case "yesterday": {
            const yesterday = new Date(today);
            yesterday.setDate(yesterday.getDate() - 1);
            return { start: yesterday, end: yesterday };
        }
        case "this_week": {
            const dayOfWeek = today.getDay();
            const startOfWeek = new Date(today);
            startOfWeek.setDate(today.getDate() - dayOfWeek);
            const endOfWeek = new Date(startOfWeek);
            endOfWeek.setDate(startOfWeek.getDate() + 6);
            return { start: startOfWeek, end: endOfWeek };
        }
        case "last_week": {
            const dayOfWeek = today.getDay();
            const startOfLastWeek = new Date(today);
            startOfLastWeek.setDate(today.getDate() - dayOfWeek - 7);
            const endOfLastWeek = new Date(startOfLastWeek);
            endOfLastWeek.setDate(startOfLastWeek.getDate() + 6);
            return { start: startOfLastWeek, end: endOfLastWeek };
        }
        case "next_week": {
            const dayOfWeek = today.getDay();
            const startOfNextWeek = new Date(today);
            startOfNextWeek.setDate(today.getDate() - dayOfWeek + 7);
            const endOfNextWeek = new Date(startOfNextWeek);
            endOfNextWeek.setDate(startOfNextWeek.getDate() + 6);
            return { start: startOfNextWeek, end: endOfNextWeek };
        }
        case "last_two_weeks": {
            const twoWeeksAgo = new Date(today);
            twoWeeksAgo.setDate(today.getDate() - 14);
            return { start: twoWeeksAgo, end: today };
        }
        case "this_month": {
            const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
            const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
            return { start: startOfMonth, end: endOfMonth };
        }
        case "last_month": {
            const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
            const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);
            return { start: startOfLastMonth, end: endOfLastMonth };
        }
        case "next_month": {
            const startOfNextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
            const endOfNextMonth = new Date(today.getFullYear(), today.getMonth() + 2, 0);
            return { start: startOfNextMonth, end: endOfNextMonth };
        }
        case "this_quarter": {
            const quarter = Math.floor(today.getMonth() / 3);
            const startOfQuarter = new Date(today.getFullYear(), quarter * 3, 1);
            const endOfQuarter = new Date(today.getFullYear(), quarter * 3 + 3, 0);
            return { start: startOfQuarter, end: endOfQuarter };
        }
        case "last_quarter": {
            const quarter = Math.floor(today.getMonth() / 3) - 1;
            const year = quarter < 0 ? today.getFullYear() - 1 : today.getFullYear();
            const adjustedQuarter = quarter < 0 ? 3 : quarter;
            const startOfQuarter = new Date(year, adjustedQuarter * 3, 1);
            const endOfQuarter = new Date(year, adjustedQuarter * 3 + 3, 0);
            return { start: startOfQuarter, end: endOfQuarter };
        }
        case "this_year": {
            const startOfYear = new Date(today.getFullYear(), 0, 1);
            const endOfYear = new Date(today.getFullYear(), 11, 31);
            return { start: startOfYear, end: endOfYear };
        }
        case "last_year": {
            const startOfLastYear = new Date(today.getFullYear() - 1, 0, 1);
            const endOfLastYear = new Date(today.getFullYear() - 1, 11, 31);
            return { start: startOfLastYear, end: endOfLastYear };
        }
        case "specific_day": {
            if (!specificDate) return { start: today, end: today };
            const parsed = new Date(specificDate);
            return { start: parsed, end: parsed };
        }
        case "custom": {
            const start = startDate ? new Date(startDate) : today;
            const end = endDate ? new Date(endDate) : today;
            return { start, end };
        }
        default:
            return { start: today, end: today };
    }
}

/**
 * Get content for a date range - includes all nested social media content
 * Hierarchy: day → dayPlan → channel (twitter/linkedin/etc) → post
 */
export const getContentRange_internal = internalQuery({
    args: {
        workspaceId: v.id("workspaces"),
        rangeType: v.string(),
        specificDate: v.optional(v.string()),
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        // Calculate the date range
        const { start, end } = calculateDateRange(
            args.rangeType,
            args.specificDate,
            args.startDate,
            args.endDate
        );

        // Generate list of date strings to look for
        const dateStrings: string[] = [];
        const current = new Date(start);
        while (current <= end) {
            dateStrings.push(formatDateString(current));
            current.setDate(current.getDate() + 1);
        }

        // Apply limit (default 7, max 30)
        const dayLimit = Math.min(args.limit || 7, 30);
        const totalDaysRequested = dateStrings.length;
        const limitedDateStrings = dateStrings.slice(0, dayLimit);
        const truncated = totalDaysRequested > dayLimit;

        // Find all day blocks in this range
        const allDayBlocks = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "day")
            )
            .collect();

        // Filter to only days in our limited range
        const dayBlocks = allDayBlocks.filter((block) =>
            limitedDateStrings.includes(block.name || "")
        );

        if (dayBlocks.length === 0) {
            return {
                found: false,
                rangeType: args.rangeType,
                dateRange: { start: formatDateString(start), end: formatDateString(end) },
                message: `No content found for ${args.rangeType}`,
                days: [],
                totalDaysRequested,
                daysReturned: 0,
                truncated,
            };
        }

        // For each day, get its full content
        const days: any[] = [];
        let totalPostCount = 0;

        for (const dayBlock of dayBlocks) {
            // Get dayPlan
            const dayPlanBlock = await ctx.db
                .query("blocks")
                .withIndex("parent", (q) => q.eq("parentId", dayBlock._id))
                .filter((q) => q.eq(q.field("type"), "dayPlan"))
                .first();

            if (!dayPlanBlock) {
                days.push({
                    day: dayBlock.name,
                    dayPlan: null,
                    channels: {},
                    postCount: 0,
                });
                continue;
            }

            // Get channels under dayPlan
            const channelBlocks = await ctx.db
                .query("blocks")
                .withIndex("parent", (q) => q.eq("parentId", dayPlanBlock._id))
                .filter((q) => q.eq(q.field("type"), "channel"))
                .collect();

            const channels: Record<string, any[]> = {};
            let dayPostCount = 0;

            for (const channel of channelBlocks) {
                const posts = await ctx.db
                    .query("blocks")
                    .withIndex("parent", (q) => q.eq("parentId", channel._id))
                    .filter((q) => q.eq(q.field("type"), "post"))
                    .collect();

                const channelName = channel.name || "unknown";
                channels[channelName] = posts.map((p) => ({
                    post: p.data?.post,
                    hashtags: p.data?.hashtags,
                    proposedContentType: p.data?.proposedContentType,
                }));
                dayPostCount += posts.length;
            }

            totalPostCount += dayPostCount;

            days.push({
                day: dayBlock.name,
                dayPlan: {
                    content: dayPlanBlock.data?.content,
                    marketingRationale: dayPlanBlock.data?.marketingRationale,
                },
                channels,
                postCount: dayPostCount,
            });
        }

        return {
            found: true,
            rangeType: args.rangeType,
            dateRange: { start: formatDateString(start), end: formatDateString(end) },
            daysWithContent: days.length,
            totalDaysRequested,
            daysReturned: days.length,
            truncated,
            totalPostCount,
            days,
        };
    },
});

/**
 * List available threads
 */
export const listThreads_internal = internalQuery({
    args: {
        workspaceId: v.id("workspaces"),
        filter: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        let query = ctx.db
            .query("threads")
            .withIndex("workspace", (q) => q.eq("workspaceId", args.workspaceId));

        const threads = await query.collect();

        if (args.filter) {
            const lowerFilter = args.filter.toLowerCase();
            return threads.filter((t) =>
                t.name.toLowerCase().includes(lowerFilter)
            );
        }

        return threads.map((t) => ({
            id: t._id,
            name: t.name,
            description: t.description,
            outputType: t.outputType,
            exposedInputs: t.exposedInputs,
        }));
    },
});

/**
 * Get brand debrief
 */
export const getBrandInfo_internal = internalQuery({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        const brandBlock = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "brandDebrief")
            )
            .first();

        if (!brandBlock) {
            return { found: false, message: "No brand debrief found" };
        }

        return {
            found: true,
            brand: brandBlock.data,
        };
    },
});

/**
 * List social posts
 */
export const listSocialPosts_internal = internalQuery({
    args: {
        workspaceId: v.id("workspaces"),
        channel: v.optional(v.string()),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        let query = ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "post")
            );

        let posts = await query.collect();

        // Filter by channel if specified
        if (args.channel && args.channel !== "all") {
            posts = posts.filter((p) => p.data?.channel === args.channel);
        }

        // Limit results
        const limit = args.limit || 10;
        posts = posts.slice(0, limit);

        return posts.map((p) => ({
            id: p._id,
            channel: p.data?.channel,
            content: p.data?.post,
            hashtags: p.data?.hashtags,
            day: p.data?.day,
        }));
    },
});

/**
 * Get chat history for memory
 */
export const getChatHistory_internal = internalQuery({
    args: {
        chatId: v.id("chats"),
        limit: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        const messages = await ctx.db
            .query("chatMessages")
            .withIndex("chat_created", (q) => q.eq("chatId", args.chatId))
            .order("desc")
            .take(args.limit || 20);

        // Reverse to get chronological order
        return messages.reverse();
    },
});

// ============================================================================
// INTERNAL MUTATIONS FOR CHAT STATE
// ============================================================================

/**
 * Set chat processing state (isProcessing, lastError)
 */
export const setChatProcessingState_internal = internalMutation({
    args: {
        chatId: v.id("chats"),
        isProcessing: v.boolean(),
        lastError: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        await ctx.db.patch(args.chatId, {
            isProcessing: args.isProcessing,
            lastError: args.lastError,
        });
    },
});

export const saveAssistantMessage_internal = internalMutation({
    args: {
        chatId: v.id("chats"),
        content: v.string(),
    },
    handler: async (ctx, args) => {
        const now = Date.now();
        const messageId = await ctx.db.insert("chatMessages", {
            chatId: args.chatId,
            role: "assistant",
            content: args.content,
            createdAt: now,
        });
        // Clear processing state when message is saved
        await ctx.db.patch(args.chatId, {
            updatedAt: now,
            isProcessing: false,
            lastError: undefined,
        });
        return messageId;
    },
});

// ============================================================================
// CONTENT MODIFICATION MUTATIONS
// ============================================================================

/**
 * Update content (post or day_plan)
 */
export const updateContent_internal = internalMutation({
    args: {
        contentId: v.id("blocks"),
        contentType: v.string(),
        newPostText: v.optional(v.string()),
        newHashtags: v.optional(v.array(v.string())),
        newDayPlanContent: v.optional(v.string()),
        newMarketingRationale: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const block = await ctx.db.get(args.contentId);
        if (!block) {
            return { success: false, error: "Content not found" };
        }

        const updates: Record<string, unknown> = { ...block.data };

        if (args.contentType === "post") {
            if (args.newPostText !== undefined) updates.post = args.newPostText;
            if (args.newHashtags !== undefined) updates.hashtags = args.newHashtags;
        } else if (args.contentType === "day_plan") {
            if (args.newDayPlanContent !== undefined) updates.content = args.newDayPlanContent;
            if (args.newMarketingRationale !== undefined) updates.marketingRationale = args.newMarketingRationale;
        }

        await ctx.db.patch(args.contentId, { data: updates });

        return { success: true, message: `${args.contentType} updated successfully` };
    },
});

/**
 * Delete content (post only - don't allow deleting day_plans)
 */
export const deleteContent_internal = internalMutation({
    args: {
        contentId: v.id("blocks"),
        contentType: v.string(),
    },
    handler: async (ctx, args) => {
        if (args.contentType === "day_plan") {
            return { success: false, error: "Cannot delete day plans, only posts" };
        }

        const block = await ctx.db.get(args.contentId);
        if (!block) {
            return { success: false, error: "Content not found" };
        }

        await ctx.db.delete(args.contentId);

        return { success: true, message: "Post deleted successfully" };
    },
});

/**
 * Create a new post
 */
export const createPost_internal = internalMutation({
    args: {
        workspaceId: v.id("workspaces"),
        day: v.string(),
        channel: v.string(),
        postText: v.string(),
        hashtags: v.optional(v.array(v.string())),
    },
    handler: async (ctx, args) => {
        // Find the day block
        const dayBlock = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "day")
            )
            .filter((q) => q.eq(q.field("name"), args.day))
            .first();

        if (!dayBlock) {
            return { success: false, error: `Day block "${args.day}" not found` };
        }

        // Find the dayPlan block
        const dayPlanBlock = await ctx.db
            .query("blocks")
            .withIndex("parent", (q) => q.eq("parentId", dayBlock._id))
            .filter((q) => q.eq(q.field("type"), "dayPlan"))
            .first();

        if (!dayPlanBlock) {
            return { success: false, error: `Day plan not found for "${args.day}"` };
        }

        // Find or create the channel block
        let channelBlock = await ctx.db
            .query("blocks")
            .withIndex("parent", (q) => q.eq("parentId", dayPlanBlock._id))
            .filter((q) => q.eq(q.field("name"), args.channel))
            .first();

        if (!channelBlock) {
            // Create the channel block
            const channelId = await ctx.db.insert("blocks", {
                workspaceId: args.workspaceId,
                type: "channel",
                name: args.channel,
                parentId: dayPlanBlock._id,
                createdAt: Date.now(),
            });
            channelBlock = await ctx.db.get(channelId);
        }

        // Create the post
        const postId = await ctx.db.insert("blocks", {
            workspaceId: args.workspaceId,
            type: "post",
            parentId: channelBlock!._id,
            createdAt: Date.now(),
            data: {
                post: args.postText,
                hashtags: args.hashtags || [],
                channel: args.channel,
                day: args.day,
            },
        });

        return {
            success: true,
            message: `Post created for ${args.channel} on ${args.day}`,
            postId,
        };
    },
});

/**
 * Regenerate content with AI
 */
export const regenerateContent_internal = internalAction({
    args: {
        workspaceId: v.id("workspaces"),
        contentId: v.id("blocks"),
        contentType: v.string(),
        instructions: v.string(),
    },
    handler: async (ctx, args) => {
        // Get the current content
        const block = await ctx.runQuery(internal.chatAgent.getBlockById_internal, {
            blockId: args.contentId,
        });

        if (!block) {
            return { success: false, error: "Content not found" };
        }

        // Get brand info for context
        const brandInfo = await ctx.runQuery(internal.chatAgent.getBrandInfo_internal, {
            workspaceId: args.workspaceId,
        });

        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

        let prompt = "";
        if (args.contentType === "post") {
            prompt = `You are a social media content expert. Rewrite this post based on the user's instructions.

Current post: "${block.data?.post}"
Current hashtags: ${JSON.stringify(block.data?.hashtags)}
Channel: ${block.data?.channel}

User instructions: "${args.instructions}"

Brand context: ${JSON.stringify(brandInfo)}

Return ONLY a JSON object with this format:
{"post": "the new post text", "hashtags": ["hashtag1", "hashtag2"]}`;
        } else {
            prompt = `You are a marketing strategist. Rewrite this day plan based on the user's instructions.

Current content: "${block.data?.content}"
Current rationale: "${block.data?.marketingRationale}"

User instructions: "${args.instructions}"

Brand context: ${JSON.stringify(brandInfo)}

Return ONLY a JSON object with this format:
{"content": "the new day plan content", "marketingRationale": "the new rationale"}`;
        }

        const response = await ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: prompt,
            config: {
                responseMimeType: "application/json",
            },
        });

        if (!response.text) {
            return { success: false, error: "AI failed to generate content" };
        }

        const newContent = JSON.parse(response.text);

        // Update the block
        if (args.contentType === "post") {
            await ctx.runMutation(internal.chatAgent.updateContent_internal, {
                contentId: args.contentId,
                contentType: "post",
                newPostText: newContent.post,
                newHashtags: newContent.hashtags,
            });
        } else {
            await ctx.runMutation(internal.chatAgent.updateContent_internal, {
                contentId: args.contentId,
                contentType: "day_plan",
                newDayPlanContent: newContent.content,
                newMarketingRationale: newContent.marketingRationale,
            });
        }

        return {
            success: true,
            message: `${args.contentType} regenerated successfully`,
            newContent,
        };
    },
});

/**
 * Helper: Get block by ID
 */
export const getBlockById_internal = internalQuery({
    args: {
        blockId: v.id("blocks"),
    },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.blockId);
    },
});

/**
 * Helper: Get chat by ID
 */
export const getChatById_internal = internalQuery({
    args: {
        chatId: v.id("chats"),
    },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.chatId);
    },
});

// ============================================================================
// MAIN ORCHESTRATOR AGENT
// ============================================================================

export const SYSTEM_PROMPT = `You are the Neade AI assistant - a helpful brand and content management assistant.

You help users with:
- Social media content planning and creation
- Brand strategy and positioning
- Design work using paper threads (templates)
- Content calendar management
- Tracking brand strategic focuses and objectives

You have access to tools to look up content, brand information, and design templates. Use them when relevant.

**Design Creation:**
When users ask to create designs, graphics, posts, or visuals, ALWAYS use the create_design tool.
Examples that should trigger create_design:
- "Create an Instagram post"
- "Design a post for LinkedIn"
- "Make a graphic for our new product launch"
- "I need a social media post about..."

Be concise, friendly, and actionable. If you don't know something, say so and offer to help find out.

When discussing dates:
- "today" = current date
- "yesterday" = day before current date
- Always format dates as "DD Month YYYY" (e.g., "4 January 2026")

Current date: {{CURRENT_DATE}}`;

/**
 * Process a user message and generate an AI response
 */
export const processMessage = internalAction({
    args: {
        chatId: v.id("chats"),
        messageId: v.id("chatMessages"),
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        // Set processing state to true
        await ctx.runMutation(internal.chatAgent.setChatProcessingState_internal, {
            chatId: args.chatId,
            isProcessing: true,
            lastError: undefined,
        });

        // 1. Load chat history for context
        const history = await ctx.runQuery(internal.chatAgent.getChatHistory_internal, {
            chatId: args.chatId,
            limit: 10,
        });

        // 2. Get the latest user message
        const userMessage = history[history.length - 1];
        if (!userMessage || userMessage.role !== "user") {
            console.error("No user message found");
            await ctx.runMutation(internal.chatAgent.setChatProcessingState_internal, {
                chatId: args.chatId,
                isProcessing: false,
                lastError: "No user message found",
            });
            return;
        }

        // 3. Build conversation history for Gemini
        const conversationHistory: ChatMessage[] = history.slice(0, -1).map((msg) => ({
            role: msg.role as "user" | "assistant",
            content: msg.content,
        }));

        // 4. Resolve any @mentions to add context
        const mentions = userMessage.mentions || [];
        let additionalContext = "";

        for (const mention of mentions) {
            const mentionContext = await resolveMention(ctx, args.workspaceId, mention);
            if (mentionContext) {
                additionalContext += `\n\n[Context from @${mention.label}]:\n${JSON.stringify(mentionContext, null, 2)}`;
            }
        }

        // 5. Build the current date for system prompt
        const now = new Date();
        const currentDate = `${now.getDate()} ${now.toLocaleString("default", { month: "long" })} ${now.getFullYear()}`;
        const systemPrompt = SYSTEM_PROMPT.replace("{{CURRENT_DATE}}", currentDate);

        // 6. Call Gemini with tools
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

        let fullUserMessage = userMessage.content;
        if (additionalContext) {
            fullUserMessage += additionalContext;
        }

        // Build contents array for multi-turn conversation
        const contents = [
            ...conversationHistory.map((msg) => ({
                role: msg.role === "assistant" ? "model" : "user",
                parts: [{ text: msg.content }],
            })),
            {
                role: "user",
                parts: [{ text: fullUserMessage }],
            },
        ];

        try {
            const response = await ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: contents as any,
                config: {
                    systemInstruction: systemPrompt,
                    tools: [{ functionDeclarations: chatAgentTools as any }],
                },
            });

            // 7. Handle function calls if any
            let finalResponse = "";
            const candidate = response.candidates?.[0];
            const modelContent = candidate?.content;
            const parts = modelContent?.parts || [];

            for (const part of parts) {
                if (part.text) {
                    finalResponse += part.text;
                } else if (part.functionCall) {
                    // Execute the function call
                    const functionName = part.functionCall.name;
                    if (!functionName) continue;

                    const toolResult = await executeToolCall(
                        ctx,
                        args.workspaceId,
                        args.chatId,
                        functionName,
                        part.functionCall.args as Record<string, unknown>
                    );

                    // Call Gemini again with the tool result
                    // IMPORTANT: Pass the complete model content (includes thought_signature for Gemini 3)
                    const followUpResponse = await ai.models.generateContent({
                        model: GEMINI_MODEL,
                        contents: [
                            ...contents,
                            modelContent, // Include full model response with thought_signature
                            {
                                role: "function",
                                parts: [
                                    {
                                        functionResponse: {
                                            name: functionName,
                                            response: {
                                                result: toolResult,
                                            },
                                        },
                                    },
                                ],
                            },
                        ] as any,
                        config: {
                            systemInstruction: systemPrompt,
                        },
                    });

                    console.log("Follow-up response after function call:", {
                        functionName,
                        hasText: !!followUpResponse.text,
                        textLength: followUpResponse.text?.length,
                        toolResult,
                    });

                    if (followUpResponse.text) {
                        finalResponse += followUpResponse.text;
                    } else {
                        // Fallback: If no text is generated, create a basic confirmation message
                        console.warn("No follow-up text generated after function call, using fallback");
                        if (functionName === "create_design") {
                            const result = toolResult as any;
                            if (result.success && result.designs && result.designs.length > 0) {
                                finalResponse += `🎨 **I've created ${result.designs.length} design variations for you!**\n\n`;
                                result.designs.forEach((design: any, i: number) => {
                                    finalResponse += `**Option ${i + 1}:** ${design.description}\n`;
                                    finalResponse += `- Dimensions: ${design.dimensions.width}×${design.dimensions.height}px\n\n`;
                                });
                                finalResponse += `Here are your designs:\n\n`;
                                // Embed the design data as JSON for the UI to parse
                                finalResponse += `\`\`\`json\n${JSON.stringify({ designs: result.designs, brandContext: result.brandContext })}\n\`\`\``;
                            } else if (result.error) {
                                finalResponse += `❌ **Design generation failed:** ${result.error}\n\nPlease try again with a different description.`;
                            } else {
                                finalResponse += `❌ No designs were generated. Please try again with more details.`;
                            }
                        } else {
                            // Generic fallback for other functions
                            finalResponse += `✅ I've completed that action for you.`;
                        }
                    }
                }
            }

            // 8. Save the assistant response
            if (finalResponse) {
                await ctx.runMutation(internal.chatAgent.saveAssistantMessage_internal, {
                    chatId: args.chatId,
                    content: finalResponse,
                });
            } else {
                // No response generated, clear processing state
                await ctx.runMutation(internal.chatAgent.setChatProcessingState_internal, {
                    chatId: args.chatId,
                    isProcessing: false,
                });
            }
        } catch (error) {
            console.error("Error processing message:", error);
            const errorMessage = error instanceof Error ? error.message : "Unknown error";

            // Set error state
            await ctx.runMutation(internal.chatAgent.setChatProcessingState_internal, {
                chatId: args.chatId,
                isProcessing: false,
                lastError: errorMessage,
            });

            // Save error message as assistant response
            await ctx.runMutation(internal.chatAgent.saveAssistantMessage_internal, {
                chatId: args.chatId,
                content: `Sorry, I encountered an error: ${errorMessage.substring(0, 100)}. Please try again.`,
            });
        }
    },
});

/**
 * Process message for streaming (returns content instead of saving)
 * Used by the streaming HTTP endpoint
 */
export const processMessageForStreaming = internalAction({
    args: {
        chatId: v.id("chats"),
        messageId: v.id("chatMessages"),
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args): Promise<{ content?: string; error?: string }> => {
        try {
            // Same logic as processMessage, but return the response instead of saving
            const history = await ctx.runQuery(internal.chatAgent.getChatHistory_internal, {
                chatId: args.chatId,
                limit: 10,
            });

            const userMessage = history[history.length - 1];
            if (!userMessage || userMessage.role !== "user") {
                return { error: "No user message found" };
            }

            const conversationHistory: ChatMessage[] = history.slice(0, -1).map((msg) => ({
                role: msg.role as "user" | "assistant",
                content: msg.content,
            }));

            const mentions = userMessage.mentions || [];
            let additionalContext = "";

            for (const mention of mentions) {
                const mentionContext = await resolveMention(ctx, args.workspaceId, mention);
                if (mentionContext) {
                    additionalContext += `\n\n[Context from @${mention.label}]:\n${JSON.stringify(mentionContext, null, 2)}`;
                }
            }

            const now = new Date();
            const currentDate = `${now.getDate()} ${now.toLocaleString("default", { month: "long" })} ${now.getFullYear()}`;
            const systemPrompt = SYSTEM_PROMPT.replace("{{CURRENT_DATE}}", currentDate);

            const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

            let fullUserMessage = userMessage.content;
            if (additionalContext) {
                fullUserMessage += additionalContext;
            }

            const contents = [
                ...conversationHistory.map((msg) => ({
                    role: msg.role === "user" ? ("user" as const) : ("model" as const),
                    parts: [{ text: msg.content }],
                })),
                {
                    role: "user" as const,
                    parts: [{ text: fullUserMessage }],
                },
            ];

            const response = await ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: contents as any,
                config: {
                    systemInstruction: systemPrompt,
                    tools: [{ functionDeclarations: chatAgentTools as any }],
                },
            });

            // Handle function calls
            let finalResponse = "";
            const candidate = response.candidates?.[0];
            const modelContent = candidate?.content;
            const parts = modelContent?.parts || [];

            for (const part of parts) {
                if (part.text) {
                    finalResponse += part.text;
                } else if (part.functionCall) {
                    const functionName = part.functionCall.name;
                    if (!functionName) continue;

                    const toolResult = await executeToolCall(
                        ctx,
                        args.workspaceId,
                        args.chatId,
                        functionName,
                        part.functionCall.args as Record<string, unknown>
                    );

                    const followUpResponse = await ai.models.generateContent({
                        model: GEMINI_MODEL,
                        contents: [
                            ...contents,
                            modelContent,
                            {
                                role: "function",
                                parts: [
                                    {
                                        functionResponse: {
                                            name: functionName,
                                            response: {
                                                result: toolResult,
                                            },
                                        },
                                    },
                                ],
                            },
                        ] as any,
                        config: {
                            systemInstruction: systemPrompt,
                        },
                    });

                    if (followUpResponse.text) {
                        finalResponse += followUpResponse.text;
                    } else {
                        // Fallback: If no text is generated, create a basic confirmation message
                        if (functionName === "create_design") {
                            const result = toolResult as any;
                            if (result.success && result.designs && result.designs.length > 0) {
                                finalResponse += `🎨 **I've created ${result.designs.length} design variations for you!**\n\n`;
                                result.designs.forEach((design: any, i: number) => {
                                    finalResponse += `**Option ${i + 1}:** ${design.description}\n`;
                                    finalResponse += `- Dimensions: ${design.dimensions.width}×${design.dimensions.height}px\n\n`;
                                });
                                finalResponse += `Here are your designs:\n\n`;
                                // Embed the design data as JSON for the UI to parse
                                finalResponse += `\`\`\`json\n${JSON.stringify({ designs: result.designs, brandContext: result.brandContext })}\n\`\`\``;
                            } else if (result.error) {
                                finalResponse += `❌ **Design generation failed:** ${result.error}\n\nPlease try again with a different description.`;
                            } else {
                                finalResponse += `❌ No designs were generated. Please try again with more details.`;
                            }
                        } else {
                            // Generic fallback for other functions
                            finalResponse += `✅ I've completed that action for you.`;
                        }
                    }
                }
            }

            return { content: finalResponse };
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "Unknown error";
            return { error: errorMessage };
        }
    },
});

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Resolve a @mention to its context data
 */
export async function resolveMention(
    ctx: any,
    workspaceId: Id<"workspaces">,
    mention: { type: string; label: string }
): Promise<unknown> {
    switch (mention.type) {
        case "today":
        case "yesterday": {
            return ctx.runQuery(internal.chatAgent.getContentRange_internal, {
                workspaceId,
                rangeType: mention.type,
            });
        }
        case "designer": {
            return ctx.runQuery(internal.chatAgent.listThreads_internal, {
                workspaceId,
            });
        }
        case "social": {
            return ctx.runQuery(internal.chatAgent.listSocialPosts_internal, {
                workspaceId,
                limit: 5,
            });
        }
        default:
            return null;
    }
}

/**
 * Execute a tool call and return the result
 */
export async function executeToolCall(
    ctx: any,
    workspaceId: Id<"workspaces">,
    chatId: Id<"chats">,
    toolName: string,
    args: Record<string, unknown>
): Promise<unknown> {
    switch (toolName) {
        case "get_content_range": {
            return ctx.runQuery(internal.chatAgent.getContentRange_internal, {
                workspaceId,
                rangeType: args.range_type as string,
                specificDate: args.specific_date as string | undefined,
                startDate: args.start_date as string | undefined,
                endDate: args.end_date as string | undefined,
                limit: args.limit as number | undefined,
            });
        }
        case "list_threads": {
            return ctx.runQuery(internal.chatAgent.listThreads_internal, {
                workspaceId,
                filter: args.filter as string | undefined,
            });
        }
        case "get_brand_info": {
            return ctx.runQuery(internal.chatAgent.getBrandInfo_internal, {
                workspaceId,
            });
        }
        case "list_social_posts": {
            return ctx.runQuery(internal.chatAgent.listSocialPosts_internal, {
                workspaceId,
                channel: args.channel as string | undefined,
                limit: args.limit as number | undefined,
            });
        }
        case "modify_content": {
            const action = args.action as string;
            const contentType = args.content_type as string;

            switch (action) {
                case "update": {
                    return ctx.runMutation(internal.chatAgent.updateContent_internal, {
                        contentId: args.content_id as Id<"blocks">,
                        contentType,
                        newPostText: args.new_post_text as string | undefined,
                        newHashtags: args.new_hashtags as string[] | undefined,
                        newDayPlanContent: args.new_day_plan_content as string | undefined,
                        newMarketingRationale: args.new_marketing_rationale as string | undefined,
                    });
                }
                case "delete": {
                    return ctx.runMutation(internal.chatAgent.deleteContent_internal, {
                        contentId: args.content_id as Id<"blocks">,
                        contentType,
                    });
                }
                case "regenerate": {
                    return ctx.runAction(internal.chatAgent.regenerateContent_internal, {
                        workspaceId,
                        contentId: args.content_id as Id<"blocks">,
                        contentType,
                        instructions: args.regenerate_instructions as string,
                    });
                }
                case "create": {
                    return ctx.runMutation(internal.chatAgent.createPost_internal, {
                        workspaceId,
                        day: args.day as string,
                        channel: args.channel as string,
                        postText: args.post_text as string,
                        hashtags: args.hashtags as string[] | undefined,
                    });
                }
                default:
                    return { error: `Unknown modify_content action: ${action}` };
            }
        }
        // NOTE: update_brand_focus case removed for MVP simplification
        case "create_design": {
            // Generate 2 design variations
            const designResult = await ctx.runAction(internal.designAgent.generateDesign, {
                workspaceId,
                type: args.type as string,
                platform: args.platform as string,
                description: args.description as string,
                style: args.style as string | undefined,
            });

            if (!designResult.success || designResult.designs.length === 0) {
                return {
                    success: false,
                    error: designResult.error || "Failed to generate designs",
                };
            }

            // Review each design internally (results used for quality control, not shown to user)
            const reviews = await Promise.all(
                designResult.designs.map((design: { code: string; description: string }) =>
                    ctx.runAction(internal.designReviewerAgent.reviewDesign, {
                        designCode: design.code,
                        designDescription: design.description,
                        brandColors: designResult.brandContext ? {
                            primary: designResult.brandContext.primaryColor,
                            secondary: designResult.brandContext.secondaryColor,
                        } : undefined,
                        platform: args.platform as string,
                        type: args.type as string,
                    })
                )
            );

            // Return designs to user (reviews are internal only)
            return {
                success: true,
                message: `Created 2 ${args.type} design variations for ${args.platform}`,
                designs: designResult.designs.map((design: { code: string; description: string; dimensions: { width: number; height: number } }, index: number) => ({
                    id: `design-${index + 1}`,
                    code: design.code,
                    description: design.description,
                    dimensions: design.dimensions,
                    // Include review score for internal ranking
                    _qualityScore: reviews[index]?.scores?.overall || 7,
                })),
                brandContext: designResult.brandContext,
            };
        }
        default:
            return { error: `Unknown tool: ${toolName}` };
    }
}
