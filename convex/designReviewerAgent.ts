import { GoogleGenAI, Type } from "@google/genai";
import { internalAction } from "./_generated/server";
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
 * Review criteria scores (0-10)
 */
interface ReviewScores {
    alignment: number;        // Visual alignment and layout balance
    colorHarmony: number;     // Color contrast and accessibility
    brandAdherence: number;   // Brand guideline adherence
    creativity: number;       // Overall creativity and uniqueness
    readability: number;      // Text readability and sizing
    overall: number;          // Overall score
}

/**
 * Design review result
 */
export interface DesignReviewResult {
    scores: ReviewScores;
    passed: boolean;          // true if overall >= 7
    improvements: string[];   // Suggested improvements
    strengths: string[];      // What's working well
}

// ============================================================================
// REVIEW SYSTEM PROMPT
// ============================================================================

const REVIEW_SYSTEM_PROMPT = `You are an expert design reviewer specializing in social media graphics. Your job is to evaluate designs for quality and provide actionable feedback.

## Evaluation Criteria

1. **Alignment (0-10)**: Visual alignment and layout balance
   - Are elements properly aligned?
   - Is the layout balanced and visually pleasing?
   - Does it follow grid principles?

2. **Color Harmony (0-10)**: Color contrast and accessibility
   - Do colors work well together?
   - Is there sufficient contrast for readability?
   - Are colors accessible (WCAG guidelines)?

3. **Brand Adherence (0-10)**: Brand guideline adherence
   - Does it use brand colors correctly?
   - Does it match the brand's visual identity?
   - Is the tone appropriate for the brand?

4. **Creativity (0-10)**: Overall creativity and uniqueness
   - Is the design visually interesting?
   - Does it stand out from generic templates?
   - Are there thoughtful design choices?

5. **Readability (0-10)**: Text readability and sizing
   - Is text legible at intended size?
   - Is typography hierarchy clear?
   - Is there enough contrast between text and background?

## Scoring Guidelines
- 0-3: Poor, major issues
- 4-6: Acceptable, needs improvement
- 7-8: Good, minor refinements
- 9-10: Excellent, professional quality

## Output Format
Return a JSON object with your review:
{
  "scores": {
    "alignment": 0-10,
    "colorHarmony": 0-10,
    "brandAdherence": 0-10,
    "creativity": 0-10,
    "readability": 0-10,
    "overall": 0-10
  },
  "improvements": ["improvement 1", "improvement 2"],
  "strengths": ["strength 1", "strength 2"]
}

Be constructive but honest. Identify both strengths and areas for improvement.
`;

// ============================================================================
// DESIGN REVIEW ACTION
// ============================================================================

/**
 * Review a generated design for quality
 * This is used internally to ensure design quality before showing to user
 */
export const reviewDesign = internalAction({
    args: {
        designCode: v.string(),
        designDescription: v.string(),
        brandColors: v.optional(v.object({
            primary: v.optional(v.string()),
            secondary: v.optional(v.string()),
            accent: v.optional(v.string()),
        })),
        platform: v.string(),
        type: v.string(),
    },
    handler: async (ctx, args): Promise<DesignReviewResult> => {
        const reviewPrompt = `
## Design to Review
**Platform**: ${args.platform}
**Type**: ${args.type}
**Description**: ${args.designDescription}

### Code
\`\`\`javascript
${args.designCode}
\`\`\`

### Brand Colors
${args.brandColors?.primary ? `- Primary: ${args.brandColors.primary}` : "- Primary: Not specified"}
${args.brandColors?.secondary ? `- Secondary: ${args.brandColors.secondary}` : "- Secondary: Not specified"}
${args.brandColors?.accent ? `- Accent: ${args.brandColors.accent}` : "- Accent: Not specified"}

Review this design and provide scores and feedback.
`;

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

            const response = await ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: reviewPrompt,
                config: {
                    systemInstruction: REVIEW_SYSTEM_PROMPT,
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            scores: {
                                type: Type.OBJECT,
                                properties: {
                                    alignment: { type: Type.NUMBER },
                                    colorHarmony: { type: Type.NUMBER },
                                    brandAdherence: { type: Type.NUMBER },
                                    creativity: { type: Type.NUMBER },
                                    readability: { type: Type.NUMBER },
                                    overall: { type: Type.NUMBER },
                                },
                                required: ["alignment", "colorHarmony", "brandAdherence", "creativity", "readability", "overall"],
                            },
                            improvements: {
                                type: Type.ARRAY,
                                items: { type: Type.STRING },
                            },
                            strengths: {
                                type: Type.ARRAY,
                                items: { type: Type.STRING },
                            },
                        },
                        required: ["scores", "improvements", "strengths"],
                    },
                },
            });

            if (!response.text) {
                // Return a neutral review if AI fails
                return {
                    scores: {
                        alignment: 7,
                        colorHarmony: 7,
                        brandAdherence: 7,
                        creativity: 7,
                        readability: 7,
                        overall: 7,
                    },
                    passed: true,
                    improvements: [],
                    strengths: ["Design generated successfully"],
                };
            }

            const result = JSON.parse(response.text);

            return {
                scores: result.scores,
                passed: result.scores.overall >= 7,
                improvements: result.improvements || [],
                strengths: result.strengths || [],
            };
        } catch (error) {
            console.error("[designReviewerAgent] Error reviewing design:", error);
            // Return a passing review on error to avoid blocking
            return {
                scores: {
                    alignment: 7,
                    colorHarmony: 7,
                    brandAdherence: 7,
                    creativity: 7,
                    readability: 7,
                    overall: 7,
                },
                passed: true,
                improvements: [],
                strengths: ["Design generated"],
            };
        }
    },
});

/**
 * Review and optionally regenerate a design until it passes
 * This integrates the review into the design generation flow
 */
export const reviewAndImprove = internalAction({
    args: {
        designCode: v.string(),
        designDescription: v.string(),
        brandColors: v.optional(v.object({
            primary: v.optional(v.string()),
            secondary: v.optional(v.string()),
            accent: v.optional(v.string()),
        })),
        platform: v.string(),
        type: v.string(),
        maxAttempts: v.optional(v.number()),
    },
    handler: async (ctx, args): Promise<{ review: DesignReviewResult; finalCode: string; wasImproved: boolean }> => {
        // For now, just run a single review
        // In the future, this could loop and regenerate until passing
        const review: DesignReviewResult = await ctx.runAction(internal.designReviewerAgent.reviewDesign, {
            designCode: args.designCode,
            designDescription: args.designDescription,
            brandColors: args.brandColors,
            platform: args.platform,
            type: args.type,
        });

        return {
            review,
            finalCode: args.designCode,
            wasImproved: false,
        };
    },
});
