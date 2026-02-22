import type { Id } from "./_generated/dataModel";

// Lightweight helpers to consistently enforce workspace scoping
export function belongsToWorkspace(
  block: { workspaceId: Id<"workspaces"> } | null,
  workspaceId: Id<"workspaces">
): boolean {
  return !!block && block.workspaceId === workspaceId;
}

export function assertBelongsToWorkspace(
  block: { workspaceId: Id<"workspaces"> } | null,
  workspaceId: Id<"workspaces">
): void {
  if (!belongsToWorkspace(block, workspaceId)) {
    throw new Error("Resource does not belong to workspace");
  }
}