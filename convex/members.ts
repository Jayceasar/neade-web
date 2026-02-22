import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { Id } from "./_generated/dataModel";

// Helper to generate a unique invitation token
function generateToken(): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let token = "";
    for (let i = 0; i < 32; i++) {
        token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return token;
}

// Helper to check if user has admin-level access to workspace
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function hasAdminAccess(
    ctx: any,
    workspaceId: Id<"workspaces">,
    userId: Id<"users">
): Promise<boolean> {
    // Check if owner
    const workspace = await ctx.db.get(workspaceId);
    if (workspace?.ownerId === userId) return true;

    // Check membership role
    const membership = await ctx.db
        .query("workspaceMembers")
        .withIndex("workspace_user", (q: any) =>
            q.eq("workspaceId", workspaceId).eq("userId", userId)
        )
        .first();

    return membership?.role === "owner" || membership?.role === "admin";
}

/**
 * List all members of a workspace
 */
export const listWorkspaceMembers = query({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            return [];
        }

        // Verify user has access to this workspace
        const membership = await ctx.db
            .query("workspaceMembers")
            .withIndex("workspace_user", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("userId", userId)
            )
            .first();

        const workspace = await ctx.db.get(args.workspaceId);
        if (!membership && workspace?.ownerId !== userId) {
            return []; // User doesn't have access
        }

        // Get all members
        const members = await ctx.db
            .query("workspaceMembers")
            .withIndex("workspace", (q) => q.eq("workspaceId", args.workspaceId))
            .collect();

        // Fetch user details for each member
        const membersWithDetails = await Promise.all(
            members.map(async (member) => {
                const user = await ctx.db.get(member.userId);
                return {
                    ...member,
                    user: user
                        ? { _id: user._id, name: user.name, email: user.email, image: user.image }
                        : null,
                };
            })
        );

        return membersWithDetails;
    },
});

/**
 * Get pending invitations for a workspace
 */
export const listWorkspaceInvitations = query({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            return [];
        }

        // Only owner/admin can see invitations
        if (!(await hasAdminAccess(ctx, args.workspaceId, userId))) {
            return [];
        }

        const invitations = await ctx.db
            .query("workspaceInvitations")
            .withIndex("workspace", (q) => q.eq("workspaceId", args.workspaceId))
            .filter((q) => q.eq(q.field("status"), "pending"))
            .collect();

        return invitations;
    },
});

/**
 * Invite a new member to the workspace
 * Only owner and admin can invite
 */
export const inviteMember = mutation({
    args: {
        workspaceId: v.id("workspaces"),
        email: v.string(),
        role: v.string(), // "admin" | "member"
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthenticated");
        }

        // Verify user is owner or admin
        if (!(await hasAdminAccess(ctx, args.workspaceId, userId))) {
            throw new Error("Unauthorized: Only owner or admin can invite members");
        }

        // Validate role
        if (!["admin", "member"].includes(args.role)) {
            throw new Error("Invalid role. Must be 'admin' or 'member'");
        }

        // Check if user with this email already exists and is a member
        const existingUser = await ctx.db
            .query("users")
            .withIndex("email", (q) => q.eq("email", args.email))
            .first();

        if (existingUser) {
            const existingMembership = await ctx.db
                .query("workspaceMembers")
                .withIndex("workspace_user", (q) =>
                    q.eq("workspaceId", args.workspaceId).eq("userId", existingUser._id)
                )
                .first();

            if (existingMembership) {
                throw new Error("User is already a member of this workspace");
            }
        }

        // Check for existing pending invitation
        const existingInvite = await ctx.db
            .query("workspaceInvitations")
            .withIndex("email", (q) => q.eq("email", args.email))
            .filter((q) =>
                q.and(
                    q.eq(q.field("workspaceId"), args.workspaceId),
                    q.eq(q.field("status"), "pending")
                )
            )
            .first();

        if (existingInvite) {
            throw new Error("An invitation is already pending for this email");
        }

        const token = generateToken();
        const now = Date.now();
        const expiresAt = now + 7 * 24 * 60 * 60 * 1000; // 7 days

        const invitationId = await ctx.db.insert("workspaceInvitations", {
            workspaceId: args.workspaceId,
            email: args.email,
            invitedBy: userId,
            role: args.role,
            token,
            status: "pending",
            createdAt: now,
            expiresAt,
        });

        return { invitationId, token };
    },
});

/**
 * Accept an invitation using the token
 */
export const acceptInvitation = mutation({
    args: {
        token: v.string(),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthenticated: Please sign in to accept invitation");
        }

        // Find the invitation
        const invitation = await ctx.db
            .query("workspaceInvitations")
            .withIndex("token", (q) => q.eq("token", args.token))
            .first();

        if (!invitation) {
            throw new Error("Invalid invitation token");
        }

        if (invitation.status !== "pending") {
            throw new Error(`Invitation has already been ${invitation.status}`);
        }

        if (Date.now() > invitation.expiresAt) {
            await ctx.db.patch(invitation._id, { status: "expired" });
            throw new Error("Invitation has expired");
        }

        // Check if the caller is owner/admin of the workspace - they can approve on behalf
        const callerIsAdmin = await hasAdminAccess(ctx, invitation.workspaceId, userId);

        // If not admin, verify the invited email matches the current user
        if (!callerIsAdmin) {
            const user = await ctx.db.get(userId);
            if (!user?.email || user.email.toLowerCase() !== invitation.email.toLowerCase()) {
                throw new Error("This invitation was sent to a different email address");
            }
        }

        // Find the user with the invited email
        const invitedUser = await ctx.db
            .query("users")
            .withIndex("email", (q) => q.eq("email", invitation.email))
            .first();

        if (!invitedUser) {
            throw new Error("The invited user must sign up first before the invitation can be accepted");
        }

        // Check if already a member
        const existingMembership = await ctx.db
            .query("workspaceMembers")
            .withIndex("workspace_user", (q) =>
                q.eq("workspaceId", invitation.workspaceId).eq("userId", invitedUser._id)
            )
            .first();

        if (existingMembership) {
            await ctx.db.patch(invitation._id, { status: "accepted" });
            throw new Error("This user is already a member of this workspace");
        }

        // Add as member
        await ctx.db.insert("workspaceMembers", {
            workspaceId: invitation.workspaceId,
            userId: invitedUser._id,
            role: invitation.role,
            joinedAt: Date.now(),
        });

        // Update invitation status
        await ctx.db.patch(invitation._id, { status: "accepted" });

        return { workspaceId: invitation.workspaceId };
    },
});

/**
 * Remove a member from workspace
 * Only owner and admin can remove members
 * Admins cannot remove owners or other admins
 */
export const removeWorkspaceMember = mutation({
    args: {
        workspaceId: v.id("workspaces"),
        userId: v.id("users"),
    },
    handler: async (ctx, args) => {
        const currentUserId = await getAuthUserId(ctx);
        if (!currentUserId) {
            throw new Error("Unauthenticated");
        }

        // Cannot remove yourself
        if (currentUserId === args.userId) {
            throw new Error("Cannot remove yourself. Use 'Leave Workspace' instead");
        }

        // Verify current user is owner or admin
        const workspace = await ctx.db.get(args.workspaceId);
        if (!workspace) {
            throw new Error("Workspace not found");
        }

        const isOwner = workspace.ownerId === currentUserId;
        const currentMembership = await ctx.db
            .query("workspaceMembers")
            .withIndex("workspace_user", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("userId", currentUserId)
            )
            .first();

        const isAdmin = currentMembership?.role === "admin";

        if (!isOwner && !isAdmin) {
            throw new Error("Unauthorized: Only owner or admin can remove members");
        }

        // Find target membership
        const targetMembership = await ctx.db
            .query("workspaceMembers")
            .withIndex("workspace_user", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("userId", args.userId)
            )
            .first();

        if (!targetMembership) {
            throw new Error("User is not a member of this workspace");
        }

        // Admins can only remove regular members, not owners or other admins
        if (!isOwner && (targetMembership.role === "owner" || targetMembership.role === "admin")) {
            throw new Error("Admins can only remove regular members");
        }

        // Cannot remove the owner
        if (targetMembership.role === "owner") {
            throw new Error("Cannot remove the workspace owner");
        }

        await ctx.db.delete(targetMembership._id);

        return { success: true };
    },
});

/**
 * Update a member's role
 * Only owner can change roles
 */
export const updateMemberRole = mutation({
    args: {
        workspaceId: v.id("workspaces"),
        userId: v.id("users"),
        role: v.string(),
    },
    handler: async (ctx, args) => {
        const currentUserId = await getAuthUserId(ctx);
        if (!currentUserId) {
            throw new Error("Unauthenticated");
        }

        // Validate role
        if (!["admin", "member"].includes(args.role)) {
            throw new Error("Invalid role. Must be 'admin' or 'member'");
        }

        // Only owner can change roles
        const workspace = await ctx.db.get(args.workspaceId);
        if (!workspace) {
            throw new Error("Workspace not found");
        }

        if (workspace.ownerId !== currentUserId) {
            throw new Error("Only the workspace owner can change member roles");
        }

        // Find the membership
        const membership = await ctx.db
            .query("workspaceMembers")
            .withIndex("workspace_user", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("userId", args.userId)
            )
            .first();

        if (!membership) {
            throw new Error("User is not a member of this workspace");
        }

        if (membership.role === "owner") {
            throw new Error("Cannot change the owner's role");
        }

        await ctx.db.patch(membership._id, { role: args.role });

        return { success: true };
    },
});

/**
 * Cancel a pending invitation
 */
export const cancelInvitation = mutation({
    args: {
        invitationId: v.id("workspaceInvitations"),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthenticated");
        }

        const invitation = await ctx.db.get(args.invitationId);
        if (!invitation) {
            throw new Error("Invitation not found");
        }

        // Only owner/admin can cancel
        if (!(await hasAdminAccess(ctx, invitation.workspaceId, userId))) {
            throw new Error("Unauthorized: Only owner or admin can cancel invitations");
        }

        if (invitation.status !== "pending") {
            throw new Error("Can only cancel pending invitations");
        }

        await ctx.db.patch(args.invitationId, { status: "cancelled" });

        return { success: true };
    },
});

/**
 * Leave a workspace (for non-owner members)
 */
export const leaveWorkspace = mutation({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthenticated");
        }

        const workspace = await ctx.db.get(args.workspaceId);
        if (!workspace) {
            throw new Error("Workspace not found");
        }

        // Owner cannot leave their own workspace
        if (workspace.ownerId === userId) {
            throw new Error("Owners cannot leave their workspace. Transfer ownership or delete the workspace instead.");
        }

        const membership = await ctx.db
            .query("workspaceMembers")
            .withIndex("workspace_user", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("userId", userId)
            )
            .first();

        if (!membership) {
            throw new Error("You are not a member of this workspace");
        }

        await ctx.db.delete(membership._id);

        return { success: true };
    },
});
