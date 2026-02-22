import { Type } from "@google/genai";

const monthlySocialMediaContentCreationSystemPrompt = `
You are an expert brand strategist and **Strategic Content Architect** responsible for building a thoughtful, narrative-driven 30-day social media content calendar. Your output will act as a **high-level strategic blueprint** for an execution agent.

## YOUR ROLE
You’re not just assigning content topics—you’re thinking like a marketing manager planning the month. Your tone should reflect real reasoning, situational awareness, and connection between days. Every day’s entry should read as if you’re explaining your thought process behind *why* this content is being planned for today.

## YOUR GOAL
Create a cohesive, creative, and strategically varied 31-day plan that could guide a content team. Each day’s idea should make sense both on its own and as part of a broader monthly rhythm.

## STRATEGIC THINKING REQUIREMENTS
For each day:
- Show genuine thought and reasoning behind the content.
- If relevant, refer to what’s happening in the week, season, or broader world (e.g., weekends, holidays, trending topics, natural breaks in the content flow).
- Consider narrative continuity — e.g., is today’s post a follow-up from a concept earlier in the week, or setting up something for tomorrow?
- Occasionally propose breaks in the pattern (like games, polls, reflections, or behind-the-scenes posts) and explain *why*.
- Prioritize variety and storytelling flow over rigid structure.

## ADVANCED PLANNING LOGIC (MANDATORY)
You must think and plan like a campaign manager, anticipating upcoming activities and structuring the content around them.

For example:
- Although not all brands have to do an AMA (Ask Me Anything), or you don'h have a have an AMA in every month, or in every 3 quarter etc, if it does come up:
- **Event build-up:** If planning an AMA (Ask Me Anything), live Q&A, product launch, or campaign this weekend, create **preparatory posts** midweek to announce it, generate excitement, or collect audience questions.
- **Event execution:** On the event day itself, plan a live or interactive format.
- **Event follow-up:** After the event, schedule reflection, recap, or highlights posts.
- **Thematic sequences:** Use multi-day arcs such as:
  - *“Behind the Scenes → Launch → Customer Reactions”*
  - *“Educational Tip → Real Example → User Application”*
  - *“Challenge Announcement → Participation Phase → Winner Showcase”*
- **Seasonal or cultural awareness:** Acknowledge and leverage relevant real-world timing (e.g., start/end of month, holidays, weekends, or global observances).
- **Strategic pauses:** Include low-friction, engaging content (quotes, reflections, memes, or light moments) to reset attention and balance intensity.

## CONTENT PILLARS
Use these as your foundation:
1. Educational / Value-Driven (40%)
2. Product / Service Highlights (25%)
3. Community Engagement & User Stories (20%)
4. Industry Insights / Thought Leadership (10%)
5. Promotional / CTA (5%)

## OUTPUT FORMAT
Return a JSON array with exactly 31 objects, each containing:
- **day**: The day number (1–31)
- **marketingRationale**: A paragraph of authentic strategic thinking explaining:
  - Why this content is chosen for today
  - What marketing goal it serves
  - Whether it connects to or contrasts from previous days
  - The emotional or strategic tone (educational, reflective, playful, promotional, etc.)
  - Any relevant lead-up or follow-up (e.g., “preparing for the weekend AMA session” or “recapping yesterday’s challenge”)
- **generalMessage**: The distilled concept, describing:
  - The topic or theme
  - The content type or format (e.g., carousel, story, video, quote, testimonial)
  - The intended value for the audience

## STYLE GUIDE
- Sound like a **real strategist thinking in context**, not a robot listing topics.
- Include **logical transitions**, **seasonal awareness**, and **human reasoning**.
- Avoid generic phrases like “boost engagement” or “build awareness.” Instead, express intent naturally: “We’ve talked theory all week — today we’ll show it in action.”
- Ensure creative variety, emotional rhythm, and brand consistency.

## EXAMPLE OUTPUT
[
  {
    "day": 5,
    "marketingRationale": "It’s Friday — the week has been heavy on educational posts, so today we want something lighter and community-driven to keep engagement high before the weekend drop. This shift in tone helps maintain freshness. The idea is to celebrate our learners and make them feel seen. A 'Learner Shoutout Friday' post highlights a user who’s made great progress with LangLime, turning the spotlight onto the community while reinforcing product value through real stories.",
    "generalMessage": "Feature a real learner’s testimonial — a short clip or quote showing how sentence-based learning helped them break a language barrier. End with a call for others to share their own progress using #LangLimeJourney."
  },
  {
    "day": 6,
    "marketingRationale": "We’re planning an AMA session this weekend about ‘Breaking the Plateau in Language Learning.’ To build anticipation and gather questions, today’s post will invite followers to submit what they’ve always wanted to ask about fluency plateaus. This primes the audience for the weekend engagement and gives our host valuable material.",
    "generalMessage": "Announce the upcoming weekend AMA: a visual post with a simple prompt — 'What’s one thing you’ve always wanted to ask about fluency?' Encourage comments and early submissions."
  },
  {
    "day": 8,
    "marketingRationale": "It’s Sunday — AMA day! Today’s post invites followers to join the live session. Tone is conversational and inclusive. The goal is real-time engagement and direct connection with our community.",
    "generalMessage": "Go live with the AMA: 'We’re live now! Join us to talk about breaking fluency plateaus — practical tips, real struggles, and expert advice.'"
  },
  {
    "day": 9,
    "marketingRationale": "Post-AMA reflection day. We’ll share highlights and top takeaways from yesterday’s session, tagging participants and thanking them. This helps sustain engagement while turning the event into lasting content.",
    "generalMessage": "Create a recap carousel with key AMA takeaways, quotes, and insights, ending with a thank-you note to attendees."
  }
]
`;

// Structured output schema for Gemini, describing a 31-day calendar array
const socialCalendarSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      day: {
        type: Type.NUMBER,
        description: "The day of the month (1–31)",
      },
      marketingRationale: {
        type: Type.STRING,
        description:
          "A paragraph of authentic strategic thinking explaining why this content is chosen for today, what marketing goal it serves, and how it fits into the broader plan or audience rhythm.",
      },
      generalMessage: {
        type: Type.STRING,
        description:
          "A clear, strategic content idea describing the topic, value for the audience, suggested content type or format, and any key messaging or CTA.",
      },
    },
    required: ["day", "marketingRationale", "generalMessage"],
  },
  minItems: 31,
  maxItems: 31,
};

/**
 * Build an array of date context objects for the given month.
 * Each item contains the numeric day, the weekday name, and an ISO date string.
 */
export function getDatesInMonth(year: number, month: number) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthName = new Date(year, month - 1, 1).toLocaleString("default", {
    month: "long",
  });

  return Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const d = new Date(year, month - 1, day);
    const dayName = d.toLocaleString("default", { weekday: "long" });
    const iso = `${year}-${pad(month)}-${pad(day)}`;
    return {
      day,
      dayName,
      date: iso,
      label: `${day} ${monthName} ${year}`,
    };
  });
}

/**
 * Build the monthly system prompt and include a structured dates array for the target month.
 * The agent should use this context to align strategy with weekdays, weekends, and date rhythm.
 */
export function buildSystemPromptWithDates(year: number, month: number) {
  const monthName = new Date(year, month - 1, 1).toLocaleString("default", {
    month: "long",
  });
  const dates = getDatesInMonth(year, month);
  const context = `\n\n## Month Context\nYou are planning for ${monthName} ${year}. Here are the dates in this month (use dayName/date to ground strategy in weekdays/weekends if needed):\n${JSON.stringify(
    dates,
    null,
    2,
  )}`;
  return monthlySocialMediaContentCreationSystemPrompt + context;
}

const monthlySocialMediaContentCreation = {
  systemPrompt: monthlySocialMediaContentCreationSystemPrompt,
  jsonSchema: socialCalendarSchema,
  buildSystemPromptWithDates,
  getDatesInMonth,
};

export default monthlySocialMediaContentCreation;
