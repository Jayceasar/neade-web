/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as agents from "../agents.js";
import type * as auth from "../auth.js";
import type * as blocks from "../blocks.js";
import type * as brandFocus from "../brandFocus.js";
import type * as brands from "../brands.js";
import type * as chat from "../chat.js";
import type * as chatAgent from "../chatAgent.js";
import type * as designAgent from "../designAgent.js";
import type * as designReviewerAgent from "../designReviewerAgent.js";
import type * as http from "../http.js";
import type * as members from "../members.js";
import type * as onboarding from "../onboarding.js";
import type * as paper from "../paper.js";
import type * as paperImages from "../paperImages.js";
import type * as paperThreads from "../paperThreads.js";
import type * as triggers from "../triggers.js";
import type * as users from "../users.js";
import type * as utils from "../utils.js";
import type * as workspaceProvisionHelper from "../workspaceProvisionHelper.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  agents: typeof agents;
  auth: typeof auth;
  blocks: typeof blocks;
  brandFocus: typeof brandFocus;
  brands: typeof brands;
  chat: typeof chat;
  chatAgent: typeof chatAgent;
  designAgent: typeof designAgent;
  designReviewerAgent: typeof designReviewerAgent;
  http: typeof http;
  members: typeof members;
  onboarding: typeof onboarding;
  paper: typeof paper;
  paperImages: typeof paperImages;
  paperThreads: typeof paperThreads;
  triggers: typeof triggers;
  users: typeof users;
  utils: typeof utils;
  workspaceProvisionHelper: typeof workspaceProvisionHelper;
  workspaces: typeof workspaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
