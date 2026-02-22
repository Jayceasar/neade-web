import { GoogleGenAI, Type } from "@google/genai";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";

// ============================================================================
// CONSTANTS
// ============================================================================
const GEMINI_MODEL = "gemini-3-flash-preview";

// ============================================================================
// TYPES
// ============================================================================

/**
 * Design request from user
 */
interface DesignRequest {
    type: "post" | "story" | "banner" | "carousel";
    platform: "instagram" | "twitter" | "linkedin" | "facebook" | "all";
    description: string;
    style?: string;
}

/**
 * Generated design output
 */
interface DesignOutput {
    code: string;           // code.code dot script
    preview?: string;       // SVG preview if executed
    description: string;    // AI description of the design
    dimensions: {
        width: number;
        height: number;
    };
}

/**
 * Design generation result with 2 variations
 */
export interface DesignGenerationResult {
    success: boolean;
    request: DesignRequest;
    designs: DesignOutput[];
    brandContext?: {
        primaryColor?: string;
        secondaryColor?: string;
        companyName?: string;
    };
    error?: string;
}

// ============================================================================
// PLATFORM DIMENSIONS
// ============================================================================

const PLATFORM_DIMENSIONS: Record<string, Record<string, { width: number; height: number }>> = {
    instagram: {
        post: { width: 1080, height: 1080 },
        story: { width: 1080, height: 1920 },
        carousel: { width: 1080, height: 1080 },
    },
    twitter: {
        post: { width: 1200, height: 675 },
        banner: { width: 1500, height: 500 },
    },
    linkedin: {
        post: { width: 1200, height: 627 },
        banner: { width: 1584, height: 396 },
    },
    facebook: {
        post: { width: 1200, height: 630 },
        story: { width: 1080, height: 1920 },
        banner: { width: 820, height: 312 },
    },
};

// ============================================================================
// DESIGN SYSTEM PROMPT
// ============================================================================

const DESIGN_SYSTEM_PROMPT = `You are an expert social media graphic designer. You create stunning, professional designs using the code.code dot API.

## Your Task
Generate JavaScript code that creates social media graphics using the provided API. You must output 2 DISTINCT design variations for every request.

## Available API (code.code dot)

### Canvas
\`\`\`javascript
// Create a canvas with dimensions and layout
canvas({ w: 1080, h: 1080, fill: '#ffffff', layout: 'v', gap: 20, padding: 40 })
  .add(items)  // Add shapes/text/canvases

// Layout modes: 'free', 'h' (horizontal), 'v' (vertical), 'grid'
\`\`\`

### Shapes
\`\`\`javascript
rect({ w: 200, h: 100, fill: '#ff0000', rx: 20 })     // Rectangle with rounded corners
circle({ r: 50, fill: '#00ff00' })                     // Circle
ellipse({ rx: 60, ry: 40, fill: '#0000ff' })          // Ellipse
text('Hello World', { size: 48, fill: '#000', weight: 'bold' })  // Text
line({ x1: 0, y1: 0, x2: 100, y2: 100, stroke: '#000' })         // Line
polygon({ points: '50,0 100,100 0,100', fill: '#f00' })          // Polygon
star({ points: 5, outerR: 50, innerR: 25, fill: 'gold' })        // Star
\`\`\`

### Shape Modifiers (Chainable)
\`\`\`javascript
.width(200).height(100)      // Set dimensions
.fill('#ff0000')             // Fill color
.stroke('#000', 2)           // Stroke color and width
.opacity(0.5)                // Transparency
.shadow({ blur: 10, color: '#00000033', x: 2, y: 2 })  // Drop shadow
.move(x, y)                  // Position absolutely
.align('center')             // Alignment: 'center', 'top', 'bottom', 'left', 'right', 'top-left', etc.
.expand('w')                 // Expand to fill width
.expand('h')                 // Expand to fill height
.expand('both')              // Expand to fill both
\`\`\`

### Color Utilities
\`\`\`javascript
rgb(255, 0, 0)               // RGB color
rgba(255, 0, 0, 0.5)         // RGBA with alpha
hsl(180, 50, 50)             // HSL color
lighten('#ff0000', 0.2)      // Lighten by 20%
darken('#ff0000', 0.2)       // Darken by 20%
mix('#ff0000', '#0000ff', 0.5)  // Mix two colors
complementary('#ff0000')     // Get complementary color
\`\`\`

### Layout Helpers
\`\`\`javascript
// Repeat elements
repeat(5, (i) => rect({ w: 50, h: 50, fill: hsl(i * 72, 70, 50) }))

// Nested canvases for complex layouts
canvas({ layout: 'h', gap: 10 })
  .add(leftSection)
  .add(rightSection)
\`\`\`

### Output
\`\`\`javascript
output(canvas)  // Must call output() with final canvas
\`\`\`

## Design Principles
1. **Visual Hierarchy**: Most important info largest, use contrast for emphasis
2. **Color Harmony**: Use brand colors, create contrast, 60-30-10 rule
3. **Whitespace**: Don't overcrowd, let elements breathe
4. **Typography**: Max 2 fonts, clear hierarchy (heading, subheading, body)
5. **Alignment**: Keep elements aligned, use grids
6. **Consistency**: Match brand style, maintain visual patterns

## Output Format
Return a JSON object with exactly 2 designs:
{
  "design1": {
    "code": "// JavaScript code here",
    "description": "Brief description of design 1"
  },
  "design2": {
    "code": "// JavaScript code here",
    "description": "Brief description of design 2"
  }
}

IMPORTANT:
- Each design MUST be complete and self-contained
- Each design MUST call output() at the end
- Make designs visually DISTINCT (different layouts, color treatments, typography approaches)
- Use brand colors if provided
- Keep text readable and properly sized
- Consider the platform dimensions
`;

// ============================================================================
// INTERNAL QUERIES
// ============================================================================

/**
 * Get brand information for design context
 */
export const getBrandForDesign_internal = internalQuery({
    args: {
        workspaceId: v.id("workspaces"),
    },
    handler: async (ctx, args) => {
        // Get brand debrief
        const brandBlock = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "brandDebrief")
            )
            .first();

        // Get brand assets (colors, logo)
        const assets = await ctx.db
            .query("blocks")
            .withIndex("workspace_type", (q) =>
                q.eq("workspaceId", args.workspaceId).eq("type", "brandAsset")
            )
            .collect();

        // Get workspace name
        const workspace = await ctx.db.get(args.workspaceId);

        // Extract colors from assets or brand debrief
        const brandColors: { primary?: string; secondary?: string; accent?: string } = {};
        
        for (const asset of assets) {
            if (asset.data?.type === "color") {
                if (asset.name?.toLowerCase().includes("primary")) {
                    brandColors.primary = asset.data.value;
                } else if (asset.name?.toLowerCase().includes("secondary")) {
                    brandColors.secondary = asset.data.value;
                } else if (asset.name?.toLowerCase().includes("accent")) {
                    brandColors.accent = asset.data.value;
                }
            }
        }

        // Fallback to brand debrief colors if no assets
        if (!brandColors.primary && brandBlock?.data?.brandPositioning?.visualIdentity) {
            const visualIdentity = brandBlock.data.brandPositioning.visualIdentity;
            if (typeof visualIdentity === "string" && visualIdentity.includes("#")) {
                // Try to extract hex color
                const colorMatch = visualIdentity.match(/#[0-9a-fA-F]{6}/);
                if (colorMatch) {
                    brandColors.primary = colorMatch[0];
                }
            }
        }

        return {
            companyName: brandBlock?.data?.companyName || workspace?.name || "Brand",
            brandDescription: brandBlock?.data?.executiveSummary || "",
            colors: brandColors,
            style: brandBlock?.data?.brandPositioning?.toneOfVoice || "professional",
        };
    },
});

// ============================================================================
// DESIGN GENERATION ACTION
// ============================================================================

/**
 * Generate social media designs
 */
export const generateDesign = internalAction({
    args: {
        workspaceId: v.id("workspaces"),
        type: v.string(), // "post" | "story" | "banner" | "carousel"
        platform: v.string(), // "instagram" | "twitter" | "linkedin" | "facebook" | "all"
        description: v.string(),
        style: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<DesignGenerationResult> => {
        // Get brand context
        const brandInfo = await ctx.runQuery(internal.designAgent.getBrandForDesign_internal, {
            workspaceId: args.workspaceId,
        });

        // Determine dimensions based on platform and type
        const platform = args.platform === "all" ? "instagram" : args.platform;
        const dimensions = PLATFORM_DIMENSIONS[platform]?.[args.type] || { width: 1080, height: 1080 };

        // Build the prompt
        const designPrompt = `
## Design Request
- **Type**: ${args.type} for ${args.platform}
- **Dimensions**: ${dimensions.width}x${dimensions.height}
- **Description**: ${args.description}
${args.style ? `- **Style**: ${args.style}` : ""}

## Brand Context
- **Company**: ${brandInfo.companyName}
- **Brand Style**: ${brandInfo.style}
${brandInfo.colors.primary ? `- **Primary Color**: ${brandInfo.colors.primary}` : ""}
${brandInfo.colors.secondary ? `- **Secondary Color**: ${brandInfo.colors.secondary}` : ""}
${brandInfo.colors.accent ? `- **Accent Color**: ${brandInfo.colors.accent}` : ""}
${brandInfo.brandDescription ? `- **About**: ${brandInfo.brandDescription.substring(0, 200)}...` : ""}

Generate 2 distinct design variations using the code.code dot API.
`;

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

            const response = await ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: designPrompt,
                config: {
                    systemInstruction: DESIGN_SYSTEM_PROMPT,
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            design1: {
                                type: Type.OBJECT,
                                properties: {
                                    code: { type: Type.STRING },
                                    description: { type: Type.STRING },
                                },
                                required: ["code", "description"],
                            },
                            design2: {
                                type: Type.OBJECT,
                                properties: {
                                    code: { type: Type.STRING },
                                    description: { type: Type.STRING },
                                },
                                required: ["code", "description"],
                            },
                        },
                        required: ["design1", "design2"],
                    },
                },
            });

            if (!response.text) {
                return {
                    success: false,
                    request: {
                        type: args.type as DesignRequest["type"],
                        platform: args.platform as DesignRequest["platform"],
                        description: args.description,
                        style: args.style,
                    },
                    designs: [],
                    error: "No response from AI model",
                };
            }

            const result = JSON.parse(response.text);

            const designs: DesignOutput[] = [
                {
                    code: result.design1.code,
                    description: result.design1.description,
                    dimensions,
                },
                {
                    code: result.design2.code,
                    description: result.design2.description,
                    dimensions,
                },
            ];

            return {
                success: true,
                request: {
                    type: args.type as DesignRequest["type"],
                    platform: args.platform as DesignRequest["platform"],
                    description: args.description,
                    style: args.style,
                },
                designs,
                brandContext: {
                    primaryColor: brandInfo.colors.primary,
                    secondaryColor: brandInfo.colors.secondary,
                    companyName: brandInfo.companyName,
                },
            };
        } catch (error) {
            console.error("[designAgent] Error generating design:", error);
            return {
                success: false,
                request: {
                    type: args.type as DesignRequest["type"],
                    platform: args.platform as DesignRequest["platform"],
                    description: args.description,
                    style: args.style,
                },
                designs: [],
                error: error instanceof Error ? error.message : "Unknown error",
            };
        }
    },
});
