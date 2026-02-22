import { v } from "convex/values";
import {
  mutation,
  query,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { assertBelongsToWorkspace } from "./utils";

export const listBlocksByWorkspace = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const blocks = await ctx.db
      .query("blocks")
      .withIndex("workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    return blocks;
  },
});

// Get blocks by type for a workspace
export const getBlocksByType = query({
  args: {
    workspaceId: v.id("workspaces"),
    type: v.string(),
  },
  handler: async (ctx, args) => {
    const blocks = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", args.type)
      )
      .collect();
    return blocks;
  },
});

// Create a new block
export const createBlock = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    type: v.string(),
    name: v.optional(v.string()),
    data: v.optional(v.any()),
    parentId: v.optional(v.id("blocks")),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("blocks", {
      workspaceId: args.workspaceId,
      type: args.type,
      name: args.name,
      data: args.data,
      parentId: args.parentId,
      createdAt: Date.now(),
    });
    return id;
  },
});

// Delete a block by ID
export const deleteBlock = mutation({
  args: {
    blockId: v.id("blocks"),
  },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.blockId);
    return { success: true };
  },
});

export const upsertBlockByType = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    type: v.string(),
    data: v.any(),
    parentId: v.optional(v.id("blocks")), // Optional parentId for explicit linking
  },
  handler: async (ctx, args) => {
    let parentId = args.parentId;

    // If no parentId provided, find the brand block to use as parent for onboarding data
    if (!parentId) {
      const brandBlock = await ctx.db
        .query("blocks")
        .withIndex("workspace_type", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("type", "brand"),
        )
        .first();

      if (!brandBlock) {
        throw new Error("No brand block found for workspace");
      }
      parentId = brandBlock._id;
    }

    const existing = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", args.type),
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        data: args.data,
        parentId: parentId, // Update parentId if provided
      });
      return existing._id;
    }

    const id = await ctx.db.insert("blocks", {
      workspaceId: args.workspaceId,
      parentId: parentId,
      type: args.type,
      data: args.data,
      createdAt: Date.now(),
    });
    return id;
  },
});

// Internal version for use by other internal actions
export const upsertBlockByType_internal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    type: v.string(),
    data: v.any(),
    parentId: v.optional(v.id("blocks")), // Optional parentId for explicit linking
  },
  handler: async (ctx, args) => {
    let parentId = args.parentId;

    // If no parentId provided, find the brand block to use as parent for onboarding data
    if (!parentId) {
      const brandBlock = await ctx.db
        .query("blocks")
        .withIndex("workspace_type", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("type", "brand"),
        )
        .first();

      if (!brandBlock) {
        throw new Error("No brand block found for workspace");
      }
      parentId = brandBlock._id;
    }

    const existing = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", args.type),
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        data: args.data,
        parentId: parentId, // Update parentId if provided
      });
      return existing._id;
    }

    const id = await ctx.db.insert("blocks", {
      workspaceId: args.workspaceId,
      parentId: parentId,
      type: args.type,
      data: args.data,
      createdAt: Date.now(),
    });
    return id;
  },
});

export const getBlockByType_internal = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    type: v.string(),
  },
  handler: async (ctx, args) => {
    const block = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", args.type),
      )
      .first();
    return block;
  },
});

// create block
export const createBlock_internal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    type: v.string(),
    data: v.optional(v.any()),
    parentId: v.optional(v.id("blocks")), // Optional parentId for explicit linking
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const newBlock = await ctx.db.insert("blocks", {
      workspaceId: args.workspaceId,
      parentId: args.parentId,
      type: args.type,
      data: args.data,
      createdAt: Date.now(),
      name: args.name,
    });
    return newBlock;
  },
});

// Update a block's data directly by id
export const updateBlockData_internal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    blockId: v.id("blocks"),
    data: v.any(),
  },
  handler: async (ctx, args) => {
    const block = await ctx.db.get(args.blockId);
    assertBelongsToWorkspace(block ?? null, args.workspaceId);
    await ctx.db.patch(args.blockId, { data: args.data });
    return args.blockId;
  },
});

// Ensure calendar structure: year -> month -> days
// If monthNumber is provided, ensures just that month. Otherwise, ensures the full year.
export const ensureCalendarStructure_internal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    year: v.number(),
    monthNumber: v.optional(v.number()), // 1-12. If null, ensures full year.
  },
  handler: async (ctx, args) => {
    const calendarBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "calendar"),
      )
      .first();

    if (!calendarBlock) {
      throw new Error("No calendar block found for workspace");
    }

    let yearBlock: Doc<"blocks"> | null = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "year"),
      )
      .filter((q) => q.eq(q.field("parentId"), calendarBlock._id))
      .filter((q) => q.eq(q.field("name"), `${args.year}`))
      .first();

    if (!yearBlock) {
      const yearId = await ctx.db.insert("blocks", {
        name: `${args.year}`,
        workspaceId: args.workspaceId,
        parentId: calendarBlock._id,
        type: "year",
        data: {},
        createdAt: Date.now(),
      });
      yearBlock = await ctx.db.get(yearId);
    }

    if (!yearBlock) {
      throw new Error("Failed to create or load year block");
    }

    const monthNames = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];

    const monthsToEnsure = args.monthNumber
      ? [args.monthNumber]
      : Array.from({ length: 12 }, (_, i) => i + 1);

    for (const monthNumber of monthsToEnsure) {
      const monthName = monthNames[monthNumber - 1] ?? "";

      let monthBlock: Doc<"blocks"> | null = await ctx.db
        .query("blocks")
        .withIndex("workspace_type", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("type", "month"),
        )
        .filter((q) => q.eq(q.field("parentId"), yearBlock!._id))
        .filter((q) => q.eq("name", `${monthName} ${args.year}`))
        .first();

      if (!monthBlock) {
        const monthId = await ctx.db.insert("blocks", {
          name: `${monthName} ${args.year}`,
          workspaceId: args.workspaceId,
          parentId: yearBlock!._id,
          type: "month",
          data: {},
          createdAt: Date.now(),
        });
        monthBlock = await ctx.db.get(monthId);
      }

      if (!monthBlock) {
        throw new Error("Failed to create or load month block");
      }

      const lastDay = new Date(args.year, monthNumber, 0).getDate();
      for (let day = 1; day <= lastDay; day++) {
        const dayBlock: Doc<"blocks"> | null = await ctx.db
          .query("blocks")
          .withIndex("parent", (q) => q.eq("parentId", monthBlock!._id))
          .filter((q) => q.eq(q.field("type"), "day"))
          .filter((q) => q.eq("name", `${day} ${monthName} ${args.year}`))
          .first();

        if (!dayBlock) {
          await ctx.db.insert("blocks", {
            name: `${day} ${monthName} ${args.year}`,
            workspaceId: args.workspaceId,
            parentId: monthBlock!._id,
            type: "day",
            data: {},
            createdAt: Date.now(),
          });
        }
      }
    }
  },
});

// Read-only: Get calendar structure IDs for a given year and month
export const getYearMonthDays_internal = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    year: v.number(),
    monthNumber: v.number(), // 1-12
  },
  handler: async (ctx, args) => {
    const calendarBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "calendar"),
      )
      .first();

    if (!calendarBlock) {
      throw new Error("No calendar block found for workspace");
    }

    const yearBlock: Doc<"blocks"> | null = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "year"),
      )
      .filter((q) => q.eq(q.field("parentId"), calendarBlock._id))
      .filter((q) => q.eq(q.field("name"), `${args.year}`))
      .first();

    if (!yearBlock) {
      throw new Error(`Year ${args.year} not found under workspace calendar`);
    }

    const monthBlock: Doc<"blocks"> | null = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("type", "month"),
      )
      .filter((q) => q.eq(q.field("parentId"), yearBlock._id))
      .filter((q) =>
        q.eq(
          "name",
          `${[
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
          ][args.monthNumber - 1]
          } ${args.year}`,
        ),
      )
      .first();

    if (!monthBlock) {
      throw new Error(
        `Month ${args.monthNumber} not found under year ${args.year}`,
      );
    }

    const dayDocs: Doc<"blocks">[] = await ctx.db
      .query("blocks")
      .withIndex("parent", (q) => q.eq("parentId", monthBlock._id))
      .filter((q) => q.eq(q.field("type"), "day"))
      .collect();

    const dayBlockIdsByDay: Record<number, Id<"blocks">> = {};
    for (const d of dayDocs) {
      const dayMatch = d.name?.match(/^(\d+)/);
      if (dayMatch && dayMatch[1]) {
        const dayNumber = parseInt(dayMatch[1], 10);
        dayBlockIdsByDay[dayNumber] = d._id;
      }
    }

    const lastDay = new Date(args.year, args.monthNumber, 0).getDate();

    return {
      calendarBlockId: calendarBlock._id,
      yearBlockId: yearBlock._id,
      monthBlockId: monthBlock._id,
      dayBlockIdsByDay,
      lastDay,
    };
  },
});

///////////////////////////////////////////////////////////////////////
///////////////////////////////////////////////////////////////////////
// CALENDAR
///////////////////////////////////////////////////////////////////////

type BlockWithChildren = Doc<"blocks"> & { children: BlockWithChildren[] };

export const getAllDescendantsOfABlockWithOptionalFilter = query({
  args: {
    workspaceId: v.id("workspaces"),
    blockId: v.id("blocks"),
    exclude: v.optional(v.array(v.string())),
    only: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<BlockWithChildren | null> => {
    const { workspaceId, blockId, exclude, only } = args;

    const rootBlock = await ctx.db.get(blockId);
    if (!rootBlock) {
      throw new Error("Block not found");
    }

    // Guard against cross-workspace access
    assertBelongsToWorkspace(rootBlock, workspaceId);

    // Early exit if root block itself is excluded
    if (exclude?.includes(rootBlock.type)) {
      return null;
    }

    // 1. Build the tree, applying only the 'exclude' filter during the build.
    const buildTree = async (
      parentId: Id<"blocks">,
    ): Promise<BlockWithChildren[]> => {
      const children = await ctx.db
        .query("blocks")
        .withIndex("parent", (q) => q.eq("parentId", parentId))
        .collect();

      let filteredChildren = children;

      if (exclude) {
        filteredChildren = filteredChildren.filter(
          (child) => !exclude.includes(child.type),
        );
      }

      const childrenWithDescendants: BlockWithChildren[] = await Promise.all(
        filteredChildren.map(async (child) => {
          const descendants = await buildTree(child._id);
          return { ...child, children: descendants };
        }),
      );

      return childrenWithDescendants;
    };

    const fullTree: BlockWithChildren = {
      ...rootBlock,
      children: await buildTree(blockId),
    };

    // 2. If 'only' filter is not provided, return the tree.
    if (!only || only.length === 0) {
      return fullTree;
    }

    // 3. Apply the 'only' filter recursively post-build.
    const filterTree = (
      node: BlockWithChildren,
      only: string[],
    ): BlockWithChildren | null => {
      const filteredChildren = node.children
        .map((child) => filterTree(child, only))
        .filter((n): n is BlockWithChildren => n !== null);

      const hasMatchingType = only.includes(node.type);
      const hasMatchingChildren = filteredChildren.length > 0;

      if (hasMatchingType || hasMatchingChildren) {
        return { ...node, children: filteredChildren };
      }

      return null;
    };

    return filterTree(fullTree, only);
  },
});

/**
 * get block by name
 */

export const getBlockByName = query({
  args: {
    workspaceId: v.id("workspaces"),
    blockName: v.string(),
  },
  handler: async (ctx, args) => {
    const { workspaceId, blockName } = args;

    const block = await ctx.db
      .query("blocks")
      .withIndex("workspace", (q) => q.eq("workspaceId", workspaceId))
      .filter((q) => q.eq(q.field("name"), blockName))
      .first();

    return block ?? null;
  },
});

export const getBlockByName_internal = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    blockName: v.string(),
  },
  handler: async (ctx, args) => {
    const { workspaceId, blockName } = args;

    const block = await ctx.db
      .query("blocks")
      .withIndex("workspace", (q) => q.eq("workspaceId", workspaceId))
      .filter((q) => q.eq(q.field("name"), blockName))
      .first();

    if (!block) {
      throw new Error(`Block ${blockName} not found`);
    }

    return block;
  },
});

/**
 * Delete all posting content for a specified month within a workspace.
 * This removes dayPlan blocks and their channel and post children under that month.
 */
export const deleteMonthlyPostingContent = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    year: v.number(),
    monthNumber: v.number(), // 1-12
  },
  handler: async (ctx, args) => {
    const { workspaceId, year, monthNumber } = args;

    const calendarBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", workspaceId).eq("type", "calendar"),
      )
      .first();

    if (!calendarBlock) {
      throw new Error("No calendar block found for workspace");
    }

    const yearBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", workspaceId).eq("type", "year"),
      )
      .filter((q) => q.eq(q.field("parentId"), calendarBlock._id))
      .filter((q) => q.eq(q.field("name"), `${year}`))
      .first();

    if (!yearBlock) {
      throw new Error(`Year ${year} not found under workspace calendar`);
    }

    const monthNames = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];
    const monthName = monthNames[monthNumber - 1] ?? "";

    const monthBlock = await ctx.db
      .query("blocks")
      .withIndex("workspace_type", (q) =>
        q.eq("workspaceId", workspaceId).eq("type", "month"),
      )
      .filter((q) => q.eq(q.field("parentId"), yearBlock._id))
      .filter((q) => q.eq(q.field("name"), `${monthName} ${year}`))
      .first();

    if (!monthBlock) {
      throw new Error(`Month ${monthNumber} not found under year ${year}`);
    }

    const dayBlocks = await ctx.db
      .query("blocks")
      .withIndex("parent", (q) => q.eq("parentId", monthBlock._id))
      .filter((q) => q.eq(q.field("type"), "day"))
      .collect();

    let deletedPosts = 0;
    let deletedChannels = 0;
    let deletedDayPlans = 0;

    for (const dayBlock of dayBlocks) {
      assertBelongsToWorkspace(dayBlock, workspaceId);

      const dayPlans = await ctx.db
        .query("blocks")
        .withIndex("parent", (q) => q.eq("parentId", dayBlock._id))
        .filter((q) => q.eq(q.field("type"), "dayPlan"))
        .collect();

      for (const dp of dayPlans) {
        assertBelongsToWorkspace(dp, workspaceId);

        const channels = await ctx.db
          .query("blocks")
          .withIndex("parent", (q) => q.eq("parentId", dp._id))
          .filter((q) => q.eq(q.field("type"), "channel"))
          .collect();

        for (const ch of channels) {
          assertBelongsToWorkspace(ch, workspaceId);

          const posts = await ctx.db
            .query("blocks")
            .withIndex("parent", (q) => q.eq("parentId", ch._id))
            .filter((q) => q.eq(q.field("type"), "post"))
            .collect();

          for (const p of posts) {
            assertBelongsToWorkspace(p, workspaceId);
            await ctx.db.delete(p._id);
            deletedPosts++;
          }

          await ctx.db.delete(ch._id);
          deletedChannels++;
        }

        await ctx.db.delete(dp._id);
        deletedDayPlans++;
      }
    }

    return {
      monthBlockId: monthBlock._id,
      dayCount: dayBlocks.length,
      deletedDayPlans,
      deletedChannels,
      deletedPosts,
    };
  },
});
