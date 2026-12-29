// Only models tested with structured output belong here.
export const catalog = [
  {
    provider: "OpenAI",
    models: [
      { id: "gpt-6.1-terra", name: "GPT-6.1 Terra" },
      { id: "gpt-6.1-sol", name: "GPT-6.1 Sol" },
    ],
  },
  {
    provider: "Anthropic",
    models: [
      { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" },
      { id: "claude-opus-5-6", name: "Claude Opus 5.6" },
    ],
  },
] as const;

export type Provider = (typeof catalog)[number]["provider"];

export const keys: Record<Provider, () => string | undefined> = {
  OpenAI: () => process.env.OPENAI_API_KEY || undefined,
  Anthropic: () => process.env.ANTHROPIC_API_KEY || undefined,
};
