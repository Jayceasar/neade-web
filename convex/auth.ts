import { Password } from "@convex-dev/auth/providers/Password";
import type { Value } from "convex/values";
import { convexAuth } from "@convex-dev/auth/server";
import { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { findUserByEmail } from "./users";
import Google from "@auth/core/providers/google";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Google,
    Password({
      profile: (params) => {
        const p = params as Record<string, unknown>;
        const email = typeof p.email === "string" ? p.email : "";
        const rawName =
          typeof p.name === "string"
            ? p.name
            : typeof p.fullName === "string"
              ? p.fullName
              : undefined;
        const name = rawName?.trim();
        const profile: Record<string, Value> & { email: string } = {
          email,
        };
        if (name && name.length > 0) {
          profile.name = name;
        }
        return profile;
      },
    }),
  ],
  callbacks: {
    // `args.type` is one of "oauth" | "email" | "phone" | "credentials" | "verification"
    // `args.provider` is the currently used provider config
    async createOrUpdateUser(ctx: MutationCtx, args) {
      if (args.existingUserId) {
        // Optionally merge updated fields into the existing user object here
        return args.existingUserId;
      }

      const email = args.profile.email ?? undefined;
      const existingUser = email ? await findUserByEmail(ctx, email) : null;
      if (existingUser?._id) {
        // Existing account: do not provision, simply return the user id.
        return existingUser._id;
      }

      const profileName =
        typeof args.profile.name === "string" ? args.profile.name : undefined;
      const name =
        (profileName && profileName.trim()) ||
        (email ? email.split("@")[0] : undefined) ||
        "User";

      const newUserId = await ctx.db.insert("users", {
        email,
        name,
      });

      await ctx.runMutation(internal.workspaces.provisionWorkspace, {
        userId: newUserId,
      });

      return newUserId;
    },
  },
});
