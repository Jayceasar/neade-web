import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

// The schema is normally optional, but Convex Auth
// requires indexes defined on `authTables`.
// The schema provides more precise TypeScript types.
export default defineSchema({
  ...authTables,
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    currentWorkspace: v.optional(v.id("workspaces")),
  }).index("email", ["email"]),

  workspaces: defineTable({
    name: v.optional(v.string()),
    ownerId: v.id("users"),
    createdAt: v.number(),
    onboarded: v.optional(v.boolean()),
  }).index("owner", ["ownerId"]),

  // Workspace membership - tracks which users belong to which workspaces
  workspaceMembers: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    role: v.string(), // "owner" | "admin" | "member"
    joinedAt: v.number(),
  })
    .index("workspace", ["workspaceId"])
    .index("user", ["userId"])
    .index("workspace_user", ["workspaceId", "userId"]),

  // Workspace invitations - pending invites
  workspaceInvitations: defineTable({
    workspaceId: v.id("workspaces"),
    email: v.string(),
    invitedBy: v.id("users"),
    role: v.string(), // Role to assign on acceptance: "admin" | "member"
    token: v.string(), // Unique token for accepting
    status: v.string(), // "pending" | "accepted" | "expired" | "cancelled"
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index("workspace", ["workspaceId"])
    .index("email", ["email"])
    .index("token", ["token"])
    .index("status", ["status"]),

  // Unified blocks table to store all data types
  blocks: defineTable({
    name: v.optional(v.string()),
    workspaceId: v.id("workspaces"),
    parentId: v.optional(v.id("blocks")), // Can reference another block as parent
    type: v.string(), // "brand", "calendar", "template", "chat", "asset", "creative", "onboarding_company", etc.
    data: v.optional(v.any()), // Flexible data storage for different block types
    createdAt: v.number(),
  })
    .index("workspace", ["workspaceId"])
    .index("workspace_type", ["workspaceId", "type"])
    .index("parent", ["parentId"])
    .index("type", ["type"])
    .index("name", ["name"]),

  // ============================================================================
  // PAPER SYSTEM TABLES
  // ============================================================================

  // Papers (paper documents)
  papers: defineTable({
    workspaceId: v.id("workspaces"),
    ownerId: v.id("users"),
    name: v.string(), // Auto-generated: "untitled-paper", "untitled-paper-1", etc.
    nodes: v.any(), // MinimalDotNode[] - serialized node data
    edges: v.any(), // Edge[] - connection data
    thumbnail: v.optional(v.string()), // Preview image URL
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("workspace", ["workspaceId"])
    .index("workspace_updated", ["workspaceId", "updatedAt"])
    .index("owner", ["ownerId"])
    .index("name", ["name"]),

  // Thread definitions (reusable templates)
  threads: defineTable({
    workspaceId: v.id("workspaces"),
    ownerId: v.id("users"),
    name: v.string(),
    description: v.optional(v.string()),
    version: v.number(),
    internalNodes: v.any(), // MinimalDotNode[]
    internalEdges: v.any(), // Edge[]
    outputNodeId: v.string(),
    exposedInputs: v.any(), // ThreadHandleMapping[]
    outputType: v.string(), // DotValueType
    collectionId: v.optional(v.string()),
    brandId: v.optional(v.string()),
    analytics: v.optional(v.any()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("workspace", ["workspaceId"])
    .index("workspace_name", ["workspaceId", "name"])
    .index("owner", ["ownerId"]),

  paperImages: defineTable({
    workspaceId: v.optional(v.id("workspaces")),
    paperId: v.optional(v.id("papers")),
    storageId: v.id("_storage"), // Convex file storage reference
    filename: v.string(),
    mimeType: v.string(),
    sizeBytes: v.number(),
    isCompressed: v.boolean(), // Whether we compressed it
    originalSizeBytes: v.optional(v.number()), // Size before compression
    createdAt: v.number(),
  })
    .index("workspace", ["workspaceId"])
    .index("paper", ["paperId"])
    .index("storage", ["storageId"]),

  // ============================================================================
  // CHAT SYSTEM TABLES
  // ============================================================================

  // Chat conversations
  chats: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    title: v.optional(v.string()),
    isProcessing: v.optional(v.boolean()), // Agent is currently processing
    lastError: v.optional(v.string()), // Last error message from agent
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("workspace", ["workspaceId"])
    .index("user", ["userId"])
    .index("workspace_updated", ["workspaceId", "updatedAt"]),

  // Chat messages
  chatMessages: defineTable({
    chatId: v.id("chats"),
    role: v.string(), // "user" | "assistant"
    content: v.string(),
    mentions: v.optional(
      v.array(
        v.object({
          type: v.string(), // "today" | "yesterday" | "designer" | "social"
          label: v.string(),
        })
      )
    ),
    createdAt: v.number(),
  })
    .index("chat", ["chatId"])
    .index("chat_created", ["chatId", "createdAt"]),
});

