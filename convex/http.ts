import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { auth } from "./auth";
import { GoogleGenAI } from "@google/genai";
import {
    chatAgentTools,
    SYSTEM_PROMPT,
    resolveMention,
    executeToolCall
} from "./chatAgent";

const http = httpRouter();

auth.addHttpRoutes(http);

/**
 * Streaming chat endpoint
 * Uses Google GenAI streaming to return chunks as they are generated
 */
http.route({
    path: "/chat/stream",
    method: "POST",
    handler: httpAction(async (ctx, request) => {
        const { chatId, messageId, workspaceId } = await request.json();

        // Validate IDs
        if (!chatId || !messageId || !workspaceId) {
            return new Response("Missing required parameters", { status: 400 });
        }

        // Create a ReadableStream for streaming
        const stream = new ReadableStream({
            async start(controller) {
                const encoder = new TextEncoder();
                const send = (data: any) => {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
                };

                try {
                    send({ type: "start" });

                    // 1. Load chat history for context
                    const history = await ctx.runQuery(internal.chatAgent.getChatHistory_internal, {
                        chatId: chatId as Id<"chats">,
                        limit: 10,
                    });

                    const userMessage = history[history.length - 1];
                    if (!userMessage || userMessage.role !== "user") {
                        send({ type: "error", error: "No user message found" });
                        controller.close();
                        return;
                    }

                    // 2. Build conversation history for Gemini
                    const conversationHistory = history.slice(0, -1).map((msg) => ({
                        role: msg.role === "assistant" ? "model" : "user",
                        parts: [{ text: msg.content }],
                    }));

                    // 3. Resolve any @mentions to add context
                    const mentions = userMessage.mentions || [];
                    let additionalContext = "";

                    for (const mention of mentions) {
                        const mentionContext = await resolveMention(ctx, workspaceId as Id<"workspaces">, mention);
                        if (mentionContext) {
                            additionalContext += `\n\n[Context from @${mention.label}]:\n${JSON.stringify(mentionContext, null, 2)}`;
                        }
                    }

                    // 4. Build the current date for system prompt
                    const now = new Date();
                    const currentDate = `${now.getDate()} ${now.toLocaleString("default", { month: "long" })} ${now.getFullYear()}`;
                    const systemPrompt = SYSTEM_PROMPT.replace("{{CURRENT_DATE}}", currentDate);

                    // 5. Call Gemini with tools
                    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

                    let fullUserMessage = userMessage.content;
                    if (additionalContext) {
                        fullUserMessage += additionalContext;
                    }

                    const contents = [
                        ...conversationHistory,
                        {
                            role: "user",
                            parts: [{ text: fullUserMessage }],
                        },
                    ];

                    const streamResponse = await ai.models.generateContentStream({
                        model: "gemini-3-flash-preview",
                        contents: contents as any,
                        config: {
                            systemInstruction: systemPrompt,
                            tools: [{ functionDeclarations: chatAgentTools as any }],
                        },
                    });

                    // 6. Iterate through stream
                    let collectedParts: any[] = [];
                    let fullText = "";

                    for await (const chunk of streamResponse) {
                        try {
                            const text = chunk.text;
                            if (text && typeof text === 'string') {
                                fullText += text;
                                send({ type: "chunk", content: text });
                            }
                        } catch (e) {
                            // chunk.text issues
                        }

                        // Collect parts for function calling check
                        const chunkParts = chunk.candidates?.[0]?.content?.parts || [];
                        collectedParts.push(...chunkParts);
                    }

                    // 7. Check for function calls from collected parts
                    const functionCalls = collectedParts
                        .filter((p: any) => p.functionCall)
                        .map((p: any) => p.functionCall);

                    // 8. Handle function calls if any
                    if (functionCalls.length > 0) {
                        // Add the model's response (with function calls) to history
                        contents.push({
                            role: "model",
                            parts: collectedParts,
                        } as any);

                        for (const fc of functionCalls) {
                            if (!fc || !fc.name) continue;

                            const toolResult = await executeToolCall(
                                ctx,
                                workspaceId as Id<"workspaces">,
                                chatId as Id<"chats">,
                                fc.name,
                                fc.args as Record<string, unknown>
                            );

                            // Add function response to history
                            contents.push({
                                role: "function",
                                parts: [{
                                    functionResponse: {
                                        name: fc.name,
                                        response: { result: toolResult },
                                    },
                                }],
                            } as any);
                        }

                        // Call Gemini again with the tool results
                        const followUpStream = await ai.models.generateContentStream({
                            model: "gemini-3-flash-preview",
                            contents: contents as any,
                            config: {
                                systemInstruction: systemPrompt,
                            },
                        });

                        // Stream the follow-up response
                        for await (const chunk of followUpStream) {
                            try {
                                const text = chunk.text;
                                if (text && typeof text === 'string') {
                                    fullText += text;
                                    send({ type: "chunk", content: text });
                                }
                            } catch (e) {
                                // Ignore
                            }
                        }
                    }

                    // Save the complete message to the database
                    if (fullText) {
                        try {
                            await ctx.runMutation(internal.chatAgent.saveAssistantMessage_internal, {
                                chatId: chatId as Id<"chats">,
                                content: fullText,
                            });
                        } catch (e) {
                            console.error("Failed to save assistant message:", e);
                        }
                    }

                    send({ type: "done" });
                } catch (error: any) {
                    console.error("Streaming error:", error);
                    send({
                        type: "error",
                        error: error.message || "Unknown streaming error"
                    });
                } finally {
                    controller.close();
                }
            },
        });

        return new Response(stream, {
            headers: {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
            },
        });
    }),
});

export default http;
