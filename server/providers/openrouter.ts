import { z } from 'zod';
import { type Case, categories, type Mail } from '../../shared/types.ts';
import { config, requireCredentials } from '../config.ts';
import { readJevPrompt, readSystemPrompt } from '../prompts.ts';
import type { Extraction } from '../services/cases.ts';
import { requestJson } from './http.ts';

const probability = z.number().min(0).max(1);
const extractionSchema = z.object({
  category: z.enum(categories),
  confidence: probability,
  uncertain: z.boolean(),
  title: z.string(),
  summary: z.string(),
  kind: z.string(),
  details: z.string(),
  source: z.string(),
  context: z.string(),
  draft: z.string(),
  dueAt: z.string().nullable(),
  identifiers: z.array(z.object({ type: z.string(), issuer: z.string(), value: z.string() })),
  entities: z.array(z.string()),
  topics: z.array(z.string()),
  action: z.object({ label: z.string(), url: z.string() }).nullable(),
  tracking: z
    .object({
      stage: z.string(),
      stages: z.array(z.string()),
      deadline: z.string().nullable(),
      location: z.string().nullable(),
      address: z.string().nullable(),
      event: z.string(),
      carrier: z.string().nullable(),
    })
    .nullable(),
  nextAction: z.object({ label: z.string(), title: z.string(), description: z.string() }).nullable(),
});
const jevSchema = z.object({
  answers: z.object({
    category: z.object({
      choice: z.enum(categories),
      confidence: probability,
      probabilities: z.record(z.string(), probability),
    }),
    reply: z.object({ noul: probability }),
    action: z.object({ noul: probability }),
    information: z.object({ noul: probability }),
  }),
});
async function call<T>(path: string, body: unknown) {
  requireCredentials('openrouter');
  return requestJson<T>(`https://openrouter.ai/api/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.openrouterKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'Unmail',
      'HTTP-Referer': config.origin,
    },
    body: JSON.stringify(body),
  });
}
const sourceContext = (messages: Mail[]) =>
  messages.slice(-12).map((m) => ({
    from: m.from,
    fromEmail: m.fromEmail,
    outgoing: m.outgoing,
    date: m.receivedAt,
    subject: m.subject,
    body: m.body.slice(0, 10000),
  }));
export async function classify(messages: Mail[], previous?: Case): Promise<Extraction> {
  return (await classifyWithJev(messages, previous)).extraction;
}

export async function classifyWithJev(messages: Mail[], previous?: Case) {
  const latest = messages.at(-1);
  if (!latest) throw new Error('No message to classify.');
  requireCredentials('openrouter');
  const [triage, prompt] = await Promise.all([readJevPrompt(), readSystemPrompt('classify-case.md')]);
  const decision = jevSchema.parse(
    await call('alpha/decisions', {
      model: config.jevModel,
      state: { email: sourceContext([latest]), previousCategory: previous?.category },
      questions: {
        category: { type: 'choice', ...triage.category },
        reply: { type: 'noul', instructions: triage.reply },
        action: { type: 'noul', instructions: triage.action },
        information: { type: 'noul', instructions: triage.information },
      },
    }),
  );
  const a = decision.answers;
  const categoryProbability = a.category.probabilities[a.category.choice] || 0;
  const firstPass = {
    category: a.category.choice,
    categoryProbability,
    categoryScores: a.category.probabilities,
    reply: a.reply.noul,
    action: a.action.noul,
    information: a.information.noul,
  };
  if (
    a.category.choice === 'unimportant' &&
    categoryProbability >= 0.97 &&
    a.reply.noul < 0.05 &&
    a.action.noul < 0.05 &&
    a.information.noul < 0.05
  ) {
    const extraction: Extraction = {
      category: 'unimportant',
      title: latest.subject,
      summary: latest.snippet,
      details: latest.body.slice(0, 600),
      kind: 'Unimportant',
      source: latest.from,
      context: '',
      draft: '',
      identifiers: [],
      entities: [latest.fromEmail],
      topics: [],
      confidence: categoryProbability,
      uncertain: false,
    };
    return { extraction, firstPass, usedExtractionModel: false };
  }
  const result = await call<{ choices: { message: { content: string } }[] }>('v1/chat/completions', {
    model: config.classificationModel,
    provider: { require_parameters: true },
    messages: [
      {
        role: 'system',
        content: prompt,
      },
      {
        role: 'user',
        content: JSON.stringify({
          now: new Date().toISOString(),
          messages: sourceContext(messages),
          previous: previous
            ? { category: previous.category, title: previous.title, summary: previous.summary }
            : null,
          firstPass: a,
        }),
      },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'mail_case', strict: true, schema: z.toJSONSchema(extractionSchema) },
    },
  });
  const parsed = extractionSchema.parse(JSON.parse(result.choices[0]?.message.content || 'null'));
  const validDate = (value: string | null) => (value && !Number.isNaN(Date.parse(value)) ? value : undefined);
  const url = parsed.action?.url;
  const verifiedUrl = url && /^https?:\/\//i.test(url) && messages.some((m) => m.body.includes(url));
  const extraction: Extraction = {
    ...parsed,
    dueAt: validDate(parsed.dueAt),
    action: parsed.action && verifiedUrl ? parsed.action : undefined,
    tracking: parsed.tracking
      ? {
          ...parsed.tracking,
          deadline: validDate(parsed.tracking.deadline),
          location: parsed.tracking.location || undefined,
          address: parsed.tracking.address || undefined,
          carrier: parsed.tracking.carrier || undefined,
        }
      : undefined,
    nextAction: parsed.nextAction || undefined,
    uncertain: parsed.uncertain || parsed.confidence < 0.75,
  };
  return { extraction, firstPass, usedExtractionModel: true };
}
export async function writeDraft(messages: Mail[], current: string, instruction: string, question = false) {
  requireCredentials('openrouter');
  const prompt = await readSystemPrompt(question ? 'answer-thread.md' : 'draft-reply.md');
  const result = await call<{ choices: { message: { content: string } }[] }>('v1/chat/completions', {
    model: config.draftModel,
    messages: [
      {
        role: 'system',
        content: prompt,
      },
      {
        role: 'user',
        content: JSON.stringify({ messages: sourceContext(messages), currentDraft: current, instruction }),
      },
    ],
  });
  const answer = result.choices[0]?.message.content?.trim();
  if (!answer) throw new Error('The writing model returned an empty response.');
  return answer;
}
