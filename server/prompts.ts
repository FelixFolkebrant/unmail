import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { categories } from '../shared/types.ts';

async function readPrompt(filename: string) {
  const prompt = (await readFile(new URL(`../prompts/${filename}`, import.meta.url), 'utf8')).trim();
  if (!prompt) throw new Error(`Prompt file ${filename} is empty.`);
  return prompt;
}

const promptText = z.string().trim().min(1);
const jevPromptSchema = z.strictObject({
  category: z.strictObject({
    instructions: promptText,
    criteria: z.record(z.enum(categories), promptText),
  }),
  reply: promptText,
  action: promptText,
  information: promptText,
});

export async function readJevPrompt() {
  const filename = 'jev-triage.json';
  const prompt = await readPrompt(filename);
  try {
    return jevPromptSchema.parse(JSON.parse(prompt));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid prompt file ${filename}. ${detail}`, { cause: error });
  }
}

export async function readSystemPrompt(filename: 'classify-case.md' | 'draft-reply.md' | 'answer-thread.md') {
  const [rules, prompt] = await Promise.all([readPrompt('shared-email-rules.md'), readPrompt(filename)]);
  return `${rules}\n\n${prompt}`;
}
