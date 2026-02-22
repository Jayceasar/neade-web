import { v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";

// Get onboarding data for current workspace
export const getOnboardingData = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }

    // Get all onboarding blocks for this workspace
    const onboardingBlocks = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "onboarding"),
      )
      .collect();

    // Organize blocks by step
    const data = {
      step1: {
        companyName: "",
        brandDescription: "",
      },
      step2: {
        website: "",
        instagram: "",
        linkedin: "",
        facebook: "",
        twitter: "",
      },
      step3: {
        coreOfferings: "",
        marketingObjectives: "",
      },
    };

    // Populate data from existing blocks
    onboardingBlocks.forEach((block) => {
      const { questionType, answer } = block.data;

      switch (questionType) {
        case "companyName":
          data.step1.companyName = answer || "";
          break;
        case "brandDescription":
          data.step1.brandDescription = answer || "";
          break;
        case "website":
          data.step2.website = answer || "";
          break;
        case "instagram":
          data.step2.instagram = answer || "";
          break;
        case "linkedin":
          data.step2.linkedin = answer || "";
          break;
        case "facebook":
          data.step2.facebook = answer || "";
          break;
        case "twitter":
          data.step2.twitter = answer || "";
          break;
        case "coreOfferings":
          data.step3.coreOfferings = answer || "";
          break;
        case "marketingObjectives":
          data.step3.marketingObjectives = answer || "";
          break;
      }
    });

    return data;
  },
});

// Get onboarding data for current workspace
export const getOnboardingData_internal = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    // Get all onboarding blocks for this workspace
    const onboardingBlocks = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "onboarding"),
      )
      .collect();

    // Organize blocks by step
    const data = {
      step1: {
        companyName: "",
        brandDescription: "",
      },
      step2: {
        website: "",
        instagram: "",
        linkedin: "",
        facebook: "",
        twitter: "",
      },
      step3: {
        coreOfferings: "",
        marketingObjectives: "",
      },
    };

    // Populate data from existing blocks
    onboardingBlocks.forEach((block) => {
      const { questionType, answer } = block.data;

      switch (questionType) {
        case "companyName":
          data.step1.companyName = answer || "";
          break;
        case "brandDescription":
          data.step1.brandDescription = answer || "";
          break;
        case "website":
          data.step2.website = answer || "";
          break;
        case "instagram":
          data.step2.instagram = answer || "";
          break;
        case "linkedin":
          data.step2.linkedin = answer || "";
          break;
        case "facebook":
          data.step2.facebook = answer || "";
          break;
        case "twitter":
          data.step2.twitter = answer || "";
          break;
        case "coreOfferings":
          data.step3.coreOfferings = answer || "";
          break;
        case "marketingObjectives":
          data.step3.marketingObjectives = answer || "";
          break;
      }
    });

    return data;
  },
});

// Save or update onboarding answer
export const saveOnboardingAnswer = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    questionType: v.string(),
    question: v.string(),
    answer: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }

    // Check if this question already exists
    const existingBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "onboarding"),
      )
      .filter((q) => q.eq(q.field("data.questionType"), args.questionType))
      .first();

    if (existingBlock) {
      // Update existing answer
      await ctx.db.patch(existingBlock._id, {
        data: {
          ...existingBlock.data,
          answer: args.answer,
          updatedAt: Date.now(),
        },
      });
      return existingBlock._id;
    } else {
      // Create new onboarding block
      const blockId = await ctx.db.insert("blocks", {
        workspaceId: args.workspaceId,
        type: "onboarding",
        data: {
          questionType: args.questionType,
          question: args.question,
          answer: args.answer,
          createdAt: Date.now(),
        },
        createdAt: Date.now(),
      });
      return blockId;
    }
  },
});

// Complete onboarding and update workspace
export const completeOnboarding = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }

    // Update workspace to mark as onboarded
    await ctx.db.patch(args.workspaceId, {
      onboarded: true,
    });

    // Get all onboarding data to update the main brand block
    const onboardingBlocks = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "onboarding"),
      )
      .collect();

    // Find the main brand block
    const brandBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "brand"),
      )
      .first();

    if (brandBlock) {
      // Compile onboarding data into brand block
      const brandData: Record<string, unknown> = { ...brandBlock.data };

      onboardingBlocks.forEach((block) => {
        const { questionType, answer } = block.data;
        brandData[questionType] = answer;
      });

      // Update brand block with onboarding data
      await ctx.db.patch(brandBlock._id, {
        data: brandData,
      });
    }

    // Automatically generate brand debrief after onboarding completion
    try {
      const brandDebrief = await ctx.scheduler.runAfter(
        0,
        internal.agents.generateBrandDebrief,
        {
          workspaceId: args.workspaceId,
        },
      );

      if (brandDebrief) {
        await ctx.scheduler.runAfter(
          0,
          internal.agents.monthlySocialMediaPlanCreationAgent,
          {
            workspaceId: args.workspaceId,
          },
        );
      }
    } catch (error) {
      console.error("Error scheduling brand debrief generation:", error);
      // Don't throw error here to avoid blocking onboarding completion
    }

    return true;
  },
});
