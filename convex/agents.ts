import { GoogleGenAI, Type } from "@google/genai";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { v } from "convex/values";
import { internal, api } from "./_generated/api";
import brandDebriefSystemPrompt from "../agents/generate_brand_debrief";
import monthlySocialMediaContentCreation from "../agents/monthlySocialMediaContentCreationSystemPrompt";
import dailyPostCreationAgent from "../agents/dailyPostCreation";

interface BrandDebriefResponse {
  companyName?: string;
  executiveSummary?: string;
  businessProfile?: object;
  coreOfferings?: string;
  targetMarket?: object;
  brandPositioning?: object;
  digitalFootprint?: object;
  industryContext?: object;
  contentStrategyRecommendations?: string;
  strategicInsights?: string;
  blockId?: string;
  error?: string;
  saveError?: string;
}

export const generateBrandDebrief = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args): Promise<BrandDebriefResponse> => {
    const brand_data = await ctx.runQuery(
      internal.onboarding.getOnboardingData_internal,
      {
        workspaceId: args.workspaceId,
      },
    );

    console.log("Brand data:", brand_data);

    // Create a placeholder block first
    const brandDebriefBlockId = await ctx.runMutation(
      internal.blocks.createBlock_internal, // Using create instead of upsert
      {
        workspaceId: args.workspaceId,
        type: "brandDebrief",
        data: {
          name: `${brand_data.step1.companyName} - Brand Debrief`,
          status: "generating",
          content: "Generating brand debrief...",
        },
      },
    );

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    // Define structured output schema for brand debrief
    const brandDebriefSchema = {
      type: Type.OBJECT,
      properties: {
        companyName: {
          type: Type.STRING,
          description: "The company/brand name",
        },
        executiveSummary: {
          type: Type.STRING,
          description: "2-3 paragraph overview of the brand",
        },
        businessProfile: {
          type: Type.OBJECT,
          properties: {
            industry: {
              type: Type.STRING,
              description: "Primary industry sector",
            },
            businessModel: {
              type: Type.STRING,
              description: "B2B, B2C, or hybrid business model",
            },
            yearsInOperation: {
              type: Type.STRING,
              description: "Estimated years in operation or company stage",
            },
            geographicReach: {
              type: Type.STRING,
              description: "Geographic market coverage",
            },
            revenueModel: {
              type: Type.STRING,
              description: "How the company generates revenue",
            },
          },
          required: [
            "industry",
            "businessModel",
            "yearsInOperation",
            "geographicReach",
            "revenueModel",
          ],
        },
        coreOfferings: {
          type: Type.STRING,
          description: "Detailed breakdown of products and services",
        },
        targetMarket: {
          type: Type.OBJECT,
          properties: {
            primaryAudience: {
              type: Type.STRING,
              description: "Primary customer demographics and characteristics",
            },
            secondaryMarkets: {
              type: Type.STRING,
              description: "Additional customer segments",
            },
            customerJourney: {
              type: Type.STRING,
              description: "How customers discover and engage with the brand",
            },
          },
          required: ["primaryAudience", "secondaryMarkets", "customerJourney"],
        },
        brandPositioning: {
          type: Type.OBJECT,
          properties: {
            brandPersonality: {
              type: Type.STRING,
              description: "Brand voice and character",
            },
            uniqueValueProposition: {
              type: Type.STRING,
              description: "Key differentiators and competitive advantages",
            },
            marketPosition: {
              type: Type.STRING,
              description: "Competitive stance in the market",
            },
          },
          required: [
            "brandPersonality",
            "uniqueValueProposition",
            "marketPosition",
          ],
        },
        digitalFootprint: {
          type: Type.OBJECT,
          properties: {
            websiteStrategy: {
              type: Type.STRING,
              description: "Website UX, conversion, and messaging analysis",
            },
            socialMediaPresence: {
              type: Type.STRING,
              description:
                "Platform-specific insights and social media strategy",
            },
            contentApproach: {
              type: Type.STRING,
              description: "Current content marketing strategy",
            },
          },
          required: [
            "websiteStrategy",
            "socialMediaPresence",
            "contentApproach",
          ],
        },
        industryContext: {
          type: Type.OBJECT,
          properties: {
            marketDynamics: {
              type: Type.STRING,
              description: "Industry trends and opportunities",
            },
            competitiveLandscape: {
              type: Type.STRING,
              description: "Key competitors and market positioning",
            },
            growthIndicators: {
              type: Type.STRING,
              description: "Expansion signals and growth potential",
            },
          },
          required: [
            "marketDynamics",
            "competitiveLandscape",
            "growthIndicators",
          ],
        },
        contentStrategyRecommendations: {
          type: Type.STRING,
          description:
            "Recommendations based on requested content types and brand analysis",
        },
        strategicInsights: {
          type: Type.STRING,
          description:
            "Key observations and recommendations for brand development",
        },
      },
      required: [
        "companyName",
        "executiveSummary",
        "businessProfile",
        "coreOfferings",
        "targetMarket",
        "brandPositioning",
        "digitalFootprint",
        "industryContext",
        "contentStrategyRecommendations",
        "strategicInsights",
      ],
    };

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Analyze this brand data and create a comprehensive brand intelligence report: ${JSON.stringify(brand_data)}`,
      config: {
        systemInstruction: brandDebriefSystemPrompt,
        responseMimeType: "application/json",
        responseSchema: brandDebriefSchema,
      },
    });

    console.log("Generated brand debrief:", response.text);

    if (response.text) {
      // Parse the JSON response to ensure it's valid
      try {
        const parsedResponse = JSON.parse(response.text);

        // Update the existing block with the full debrief
        await ctx.runMutation(internal.blocks.updateBlockData_internal, {
          workspaceId: args.workspaceId,
          blockId: brandDebriefBlockId,
          data: { status: "completed", content: parsedResponse },
        });

        console.log("Brand debrief updated in block:", brandDebriefBlockId);

        return {
          ...parsedResponse,
          blockId: brandDebriefBlockId,
        };
      } catch (error) {
        console.error("Error parsing or saving brand debrief:", error);
        // Optionally update the block with an error state
        await ctx.runMutation(internal.blocks.updateBlockData_internal, {
          workspaceId: args.workspaceId,
          blockId: brandDebriefBlockId,
          data: {
            status: "error",
            content: "Failed to generate or parse brand debrief.",
          },
        });
        return { error: "Failed to parse brand debrief response" };
      }
    }

    // Handle no response from AI
    await ctx.runMutation(internal.blocks.updateBlockData_internal, {
      workspaceId: args.workspaceId,
      blockId: brandDebriefBlockId,
      data: { status: "error", content: "No response from AI." },
    });

    return { error: "No response generated" };
  },
});

////////////////////////////////////////////////////////////////////////////
////////////////////////////////////////////////////////////////////////////
// Socials
////////////////////////////////////////////////////////////////////////////
////////////////////////////////////////////////////////////////////////////

/**
 * Monthly social media content creation agents
 * This agent is responsible for creating social media content on a monthly basis.
 * It creates gener
 * based on the brand debrief and industry trends.
 *
 * @param {string} workspaceId - The ID of the workspace.
 * @param {number} year - The year for which to create content (default: current year).
 * @param {number} month - The month for which to create content (default: current month).
 */

export const monthlySocialMediaPlanCreationAgent = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    year: v.optional(v.number()),
    month: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const currentDate = new Date();
    const year = args.year || currentDate.getFullYear();
    const month = args.month || currentDate.getMonth() + 1;

    const brand_data = await ctx.runQuery(
      internal.onboarding.getOnboardingData_internal,
      {
        workspaceId: args.workspaceId,
      },
    );

    // Get active brand focuses
    const activeBrandFocuses = await ctx.runQuery(
      internal.brandFocus.getActiveBrandFocuses_internal,
      {
        workspaceId: args.workspaceId,
      },
    );

    // Build brand focus context
    let brandFocusContext = "";
    if (activeBrandFocuses && activeBrandFocuses.length > 0) {
      brandFocusContext = `\n\nActive Brand Strategic Focuses:\n${activeBrandFocuses.map(f => `- ${f.objective}: ${f.context}\n  Impact Areas: ${f.impactAreas.join(", ")}`).join("\n")}`;
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Analyze this brand data and create a content plan for social media: ${JSON.stringify(brand_data)}${brandFocusContext}`,
      config: {
        systemInstruction:
          monthlySocialMediaContentCreation.buildSystemPromptWithDates(
            year,
            month,
          ),
        responseMimeType: "application/json",
        responseSchema: monthlySocialMediaContentCreation.jsonSchema,
      },
    });

    console.log("Generated social calendar:", response.text);

    if (response.text) {
      // Parse the JSON response to ensure it's valid
      const parsed = JSON.parse(response.text);

      //////////////////////////////////////////////////////////////
      // review with reviewer agent

      for (const content of parsed) {
        const day = content.day;
        const date = new Date(year, month - 1, day);
        const dayName = `${date.getDate()} ${date.toLocaleString("default", {
          month: "long",
        })} ${date.getFullYear()}`;

        const dayBlock = await ctx.runQuery(
          internal.blocks.getBlockByName_internal,
          {
            workspaceId: args.workspaceId,
            blockName: dayName,
          },
        );

        if (dayBlock) {
          await ctx.runMutation(internal.blocks.createBlock_internal, {
            workspaceId: args.workspaceId,
            type: "dayPlan",
            data: {
              name: `Day plan for ${dayName}`,
              status: "draft",
              content: content.generalMessage,
              marketingRationale: content.marketingRationale,
            },
            parentId: dayBlock._id,
          });
        }
      }

      // run the daily post generation function for each day in the month
      await ctx.runAction(internal.agents.monthlyPostGenerator, {
        workspaceId: args.workspaceId,
        year: year,
        month: month,
        channels: {
          twitter: 2,
          linkedin: 1,
          facebook: 1,
          instagram: 1,
        },
      });

      return parsed;
    }
  },
});

/**
 * Monthly post generator
 * this calls the daily post generation function for each day in the specified month.
 * it passes the day plan block to the daily post generation function.
 * it also passes how may posts should be created for each channel. for example:
 * {
 *   "twitter": 10,
 *   "linkedin": 1,
 *   "facebook": 1,
 *   "instagram": 1,
 * }
 */

type PostContent = {
  post: string;
  hashtags: string[];
  proposedContentType: string;
};

type DayChannels = {
  twitter?: PostContent[];
  linkedin?: PostContent[];
  facebook?: PostContent[];
  instagram?: PostContent[];
};

type DailyPostGeneratorResponse =
  | {
    day: string;
    dayPlan: string;
    channels: DayChannels;
  }
  | {
    error: string;
    text: string;
  };

type MonthlyPostGeneratorResponse = {
  month: string;
  days: Array<{
    day: string;
    dayPlan: string;
    channels: DayChannels;
  }>;
};

// Updated monthlyPostGenerator function
export const monthlyPostGenerator = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    year: v.number(),
    month: v.number(),
    channels: v.object({
      twitter: v.optional(v.number()),
      linkedin: v.optional(v.number()),
      facebook: v.optional(v.number()),
      instagram: v.optional(v.number()),
    }),
  },
  handler: async (ctx, args): Promise<MonthlyPostGeneratorResponse> => {
    const promises: Promise<DailyPostGeneratorResponse>[] = [];
    const daysInMonth = new Date(args.year, args.month, 0).getDate();

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(args.year, args.month - 1, day);
      const dateString = `${date.getDate()} ${date.toLocaleString("default", {
        month: "long",
      })} ${date.getFullYear()}`;

      promises.push(
        ctx.runAction(internal.agents.dailyPostGenerator, {
          workspaceId: args.workspaceId,
          date: dateString,
          channels: args.channels,
        }),
      );
    }

    const settled = await Promise.allSettled(promises);

    const fulfilled = settled.filter(
      (s): s is PromiseFulfilledResult<DailyPostGeneratorResponse> =>
        s.status === "fulfilled",
    );
    const rejected = settled.filter((s) => s.status === "rejected");

    const results = fulfilled.map((s) => s.value);

    // Filter out errors and log them
    const errorsFromResults = results.filter(
      (result): result is { error: string; text: string } => "error" in result,
    );
    const errorsFromRejected = rejected.map((r) => ({
      error: "action_failed",
      text: String((r as PromiseRejectedResult).reason ?? "Unknown error"),
    }));
    const errors = [...errorsFromResults, ...errorsFromRejected];

    if (errors.length > 0) {
      console.error(
        "Errors generating posts:",
        errors.map((e) => e.text),
      );
    }

    // Filter successful results
    const successfulDays = results.filter(
      (
        result,
      ): result is { day: string; dayPlan: string; channels: DayChannels } =>
        !("error" in result),
    );

    // Format month string
    // const monthDate = new Date(args.year, args.month - 1, 1);
    const monthString = `${args.year}-${String(args.month).padStart(2, "0")}`;

    return {
      month: monthString,
      days: successfulDays,
    };
  },
});

/**
 * Daily post generator
 * for each channel, it calls the post creator agent to based on the number of posts to create for that channel.

 */

// Updated dailyPostGenerator function
export const dailyPostGenerator = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    date: v.string(),
    channels: v.object({
      twitter: v.optional(v.number()),
      linkedin: v.optional(v.number()),
      facebook: v.optional(v.number()),
      instagram: v.optional(v.number()),
    }),
  },
  handler: async (ctx, args): Promise<DailyPostGeneratorResponse> => {
    // Step 1: get the day block
    const dayBlock = await ctx.runQuery(
      internal.blocks.getBlockByName_internal,
      {
        workspaceId: args.workspaceId,
        blockName: args.date,
      },
    );

    if (!dayBlock) {
      return {
        error: "Not found",
        text: `Day block not found for the specified date: ${args.date}`,
      };
    }

    // Step 2: get the day plan block
    const dayPlanBlockTree = await ctx.runQuery(
      api.blocks.getAllDescendantsOfABlockWithOptionalFilter,
      {
        workspaceId: args.workspaceId,
        blockId: dayBlock._id,
        only: ["dayPlan"],
      },
    );

    const dayPlanBlock = dayPlanBlockTree?.children[0];

    if (!dayPlanBlock) {
      return {
        error: "Not found",
        text: `Day plan not found for the specified date: ${args.date}`,
      };
    }

    // Step 3: get the brand debrief block
    const brandDebriefBlock = await ctx.runQuery(
      internal.blocks.getBlockByType_internal,
      {
        type: "brandDebrief",
        workspaceId: args.workspaceId,
      },
    );

    if (!brandDebriefBlock) {
      return {
        error: "Not found",
        text: `Brand debrief not found for the specified workspace: ${args.workspaceId}`,
      };
    }

    // Step 3.5: get active brand focuses
    const activeBrandFocuses = await ctx.runQuery(
      internal.brandFocus.getActiveBrandFocuses_internal,
      {
        workspaceId: args.workspaceId,
      },
    );

    // Step 4: Build the channels input for the AI
    const channelsArray: string[] = [];
    const channelsConfig: Record<string, number> = {};

    if (args.channels.twitter) {
      channelsArray.push("twitter");
      channelsConfig.twitter = args.channels.twitter;
    }
    if (args.channels.linkedin) {
      channelsArray.push("linkedin");
      channelsConfig.linkedin = args.channels.linkedin;
    }
    if (args.channels.facebook) {
      channelsArray.push("facebook");
      channelsConfig.facebook = args.channels.facebook;
    }
    if (args.channels.instagram) {
      channelsArray.push("instagram");
      channelsConfig.instagram = args.channels.instagram;
    }

    // Step 5: build a dynamic response schema requiring the requested channels
    const baseSchema = dailyPostCreationAgent.schema as {
      properties: {
        day: unknown;
        dayPlan: unknown;
        channels: {
          properties: Record<string, unknown>;
        };
      };
    };
    const baseChannelProps = (baseSchema?.properties?.channels?.properties ??
      {}) as Record<string, unknown>;

    const requestedChannels = Object.entries(channelsConfig)
      .filter(([, count]) => typeof count === "number" && count > 0)
      .map(([channel]) => channel);

    const channelsSchemaProperties: Record<string, unknown> = {};
    const channelsRequired: string[] = [];
    for (const ch of requestedChannels) {
      if (baseChannelProps[ch]) {
        channelsSchemaProperties[ch] = baseChannelProps[ch];
        channelsRequired.push(ch);
      }
    }

    const dynamicResponseSchema = {
      type: Type.OBJECT,
      properties: {
        day: baseSchema.properties.day,
        dayPlan: baseSchema.properties.dayPlan,
        channels: {
          type: Type.OBJECT,
          description: "Posts organized by requested channels",
          properties: channelsSchemaProperties,
          required: channelsRequired,
        },
      },
      required: ["day", "dayPlan", "channels"],
    };

    // Step 6: call the post creator agent with stricter instructions
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const allowedChannelsList = requestedChannels.join(", ");

    // Build brand focus context
    let brandFocusContext = "";
    if (activeBrandFocuses && activeBrandFocuses.length > 0) {
      brandFocusContext = `\n\nActive Brand Strategic Focuses:\n${activeBrandFocuses.map(f => `- ${f.objective}: ${f.context}\n  Impact Areas: ${f.impactAreas.join(", ")}`).join("\n")}`;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `
Brand Debrief: ${JSON.stringify(brandDebriefBlock?.data.content)}${brandFocusContext}

Day Plan: ${JSON.stringify(dayPlanBlock.data)}

Channels and Posts Per Channel: ${JSON.stringify(channelsConfig)}

Requested Channels: ${allowedChannelsList}

STRICT REQUIREMENTS:
- Only output the following channels: ${allowedChannelsList}
- For each channel listed, produce EXACTLY the specified number of posts.
- Do not include any unrequested channels.

Please create the following number of posts for each channel:
${Object.entries(channelsConfig)
          .map(([channel, count]) => `- ${channel}: ${count} post(s)`)
          .join("\n")}

Return the day as: ${args.date}
Return the dayPlan as the generalMessage from the day plan data.
`,
      config: {
        systemInstruction: dailyPostCreationAgent.prompt,
        responseMimeType: "application/json",
        responseSchema: dynamicResponseSchema,
      },
    });

    if (!response.text) {
      return { error: "AIError", text: "AI did not generate a response." };
    }

    let parsedResponse: unknown = JSON.parse(response.text);

    // Step 7: validate presence and counts for requested channels; attempt one retry if invalid
    const issues: string[] = [];
    const parsedChannels =
      typeof parsedResponse === "object" &&
        parsedResponse !== null &&
        "channels" in parsedResponse
        ? (parsedResponse as { channels: unknown }).channels
        : undefined;
    const resultChannels = (parsedChannels ?? {}) as Record<string, unknown>;
    for (const ch of requestedChannels) {
      if (!(ch in resultChannels)) {
        issues.push(`Missing channel in output: ${ch}`);
        continue;
      }
      const expected = channelsConfig[ch];
      const value = resultChannels[ch];
      const actual = Array.isArray(value) ? value.length : 0;
      if (typeof expected === "number" && actual !== expected) {
        issues.push(
          `Count mismatch for ${ch}: expected ${expected}, got ${actual}`,
        );
      }
    }

    if (issues.length > 0) {
      console.warn("DailyPostGenerator validation issues:", issues);

      const retry = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `
Brand Debrief: ${JSON.stringify(brandDebriefBlock?.data.content)}${brandFocusContext}

Day Plan: ${JSON.stringify(dayPlanBlock.data)}

Channels and Posts Per Channel: ${JSON.stringify(channelsConfig)}

Requested Channels: ${allowedChannelsList}

Your previous output did not satisfy the strict requirements (${issues.join(", ")}).
REGENERATE NOW and strictly follow:
- Only output these channels: ${allowedChannelsList}
- For each channel, produce EXACTLY the specified number of posts.
- Ensure each requested channel key exists in the \"channels\" object.

Please create the following number of posts for each channel:
${Object.entries(channelsConfig)
            .map(([channel, count]) => `- ${channel}: ${count} post(s)`)
            .join("\n")}

Return the day as: ${args.date}
Return the dayPlan as the generalMessage from the day plan data.
`,
        config: {
          systemInstruction: dailyPostCreationAgent.prompt,
          responseMimeType: "application/json",
          responseSchema: dynamicResponseSchema,
        },
      });

      if (retry.text) {
        const retryParsed: unknown = JSON.parse(retry.text);
        // proceed with retryParsed as final output
        // fall through to persistence and return below
        parsedResponse = retryParsed;
      }
    }

    // Step 8: persist channel and post blocks under the day plan
    const finalResponse: {
      day: string;
      dayPlan: string;
      channels: DayChannels;
    } = parsedResponse as {
      day: string;
      dayPlan: string;
      channels: DayChannels;
    };

    // Fetch existing channel children under the day plan to avoid duplicates
    const channelTreeUnknown = await ctx.runQuery(
      api.blocks.getAllDescendantsOfABlockWithOptionalFilter,
      {
        workspaceId: args.workspaceId,
        blockId: dayPlanBlock._id,
        only: ["channel"],
      },
    );

    let existingChannelChildren: Array<{
      _id: Id<"blocks">;
      type: string;
      name?: string;
    }> = [];
    if (channelTreeUnknown && Array.isArray(channelTreeUnknown.children)) {
      existingChannelChildren = channelTreeUnknown.children.filter(
        (c) => c.type === "channel",
      );
    }

    const existingChannelsByName = new Map<string, Id<"blocks">>();
    for (const child of existingChannelChildren) {
      if (child.name) existingChannelsByName.set(child.name, child._id);
    }

    // For each requested channel, ensure a channel block exists and create post blocks
    for (const channelName of requestedChannels) {
      const postsForChannel =
        finalResponse.channels[channelName as keyof DayChannels];
      if (!Array.isArray(postsForChannel) || postsForChannel.length === 0) {
        continue;
      }

      let channelBlockId: Id<"blocks"> | undefined =
        existingChannelsByName.get(channelName);
      if (!channelBlockId) {
        channelBlockId = await ctx.runMutation(
          internal.blocks.createBlock_internal,
          {
            workspaceId: args.workspaceId,
            type: "channel",
            name: channelName,
            parentId: dayPlanBlock._id,
          },
        );
      }

      for (const postItem of postsForChannel) {
        await ctx.runMutation(internal.blocks.createBlock_internal, {
          workspaceId: args.workspaceId,
          type: "post",
          parentId: channelBlockId,
          data: {
            ...postItem,
            day: finalResponse.day,
            channel: channelName,
            dayPlan: finalResponse.dayPlan,
          },
        });
      }
    }

    return finalResponse;
  },
});

/**
 * Post creator agent
 * This agent is responsible for creating social media posts on a daily basis.
 * It creates content for each social media platform (e.g., Twitter, LinkedIn, Facebook)
 * based on the brand debrief and industry trends.
 * @param {string} workspaceId - The ID of the workspace.
 * @param {string} date - The date for which to create the post (format: "YYYY-MM-DD").
 * @param {string} brandDebrief - Optional brand debrief content.
 * @param {string} channel - The social media platform to post to (e.g., "twitter", "linkedin", "facebook").
 *
 */

// export const reviewerAgent = internalAction({
//   args: {
//     instruction: v.string(),
//     schema: v.any(),
//     data: v.any(),
//     workspaceId: v.id("workspaces"),
//   },

//   handler: async (ctx, args) => {
//     const brandDebriefBlock = await ctx.runQuery(
//       internal.blocks.getBlockByType_internal,
//       {
//         type: "brandDebrief",
//         workspaceId: args.workspaceId,
//       },
//     );

//     const instruct = `You are a pro reviewer with insight. Your general goal is to get data provided to you and review it, and tweak where needed.
//     IMPORTANT!!!!: You also have to maintain the structure of the initial data in your response.

//     These are your custom instructions: ${args.instruction}`;

//     const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

//     const response = await ai.models.generateContent({
//       model: "gemini-3-flash-preview",
//       contents: `Review this data: ${args.data}. Here is context on the brand: ${brandDebriefBlock} `,
//       config: {
//         systemInstruction: instruct,

//         responseMimeType: "application/json",
//         responseSchema: args.schema,
//       },
//     });

//     if (response.text) {
//       return JSON.parse(response.text);
//     }
//   },
// });
