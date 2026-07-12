import { ContextResult } from './types';
import { InterviewSession } from './InterviewSession';

export class PromptBuilder {
  /**
   * Build the structured prompt using independent blocks and context ranking
   */
  public build(session: InterviewSession, contexts: ContextResult[]): string {
    const question = session.currentQuestion;
    
    // 1. Rank contexts by relevance to the active question
    const rankedContexts = this.rankContexts(question, contexts);

    // 2. Build system instructions tailored to the candidate's role
    const systemBlock = this.getSystemBlock(session.settings.role);

    // 3. Build individual context blocks in ranked order
    const contextBlocks = rankedContexts
      .map(c => this.formatContextBlock(c))
      .filter(blockText => blockText.length > 0)
      .join('\n\n');

    // 4. Assemble everything
    const promptParts: string[] = [
      systemBlock
    ];

    if (contextBlocks) {
      promptParts.push('### ADDITIONAL CONTEXT');
      promptParts.push(contextBlocks);
    }

    promptParts.push('### ACTIVE QUESTION TO ANSWER');
    promptParts.push(`Interview question: ${question}`);

    return promptParts.join('\n\n');
  }

  /**
   * Formats a ContextResult into a structured Markdown block
   */
  private formatContextBlock(context: ContextResult): string {
    if (!context.content) return '';

    let contentStr = '';
    if (typeof context.content === 'string') {
      contentStr = context.content.trim();
    } else {
      contentStr = JSON.stringify(context.content, null, 2);
    }

    if (!contentStr) return '';

    return `[Block Type: ${context.type.toUpperCase()}] (Confidence: ${(context.confidence * 100).toFixed(0)}%)\n${contentStr}`;
  }

  /**
   * Ranks contexts based on keyword matching and relevance to the active question
   */
  private rankContexts(question: string, contexts: ContextResult[]): ContextResult[] {
    const scored = contexts.map(context => {
      let score = context.confidence * 100; // Base score scaled by confidence

      const lowerQ = question.toLowerCase();

      switch (context.type) {
        case 'ocr':
          // High priority if question looks code or technical problem related
          if (/code|write|function|class|algorithm|reverse|list|array|tree|graph|binary|complexity|leet|sql/i.test(lowerQ)) {
            score += 60;
          }
          break;

        case 'resume':
          // High priority if question refers to user's background/projects
          if (/you|your|resume|background|experience|project|work|skills|tell me about yourself/i.test(lowerQ)) {
            score += 50;
          }
          break;

        case 'company':
          // High priority if question relates to leadership principles/culture/company choices
          if (/culture|principle|value|leadership|why this company|amazon|google|meta/i.test(lowerQ)) {
            score += 50;
          }
          break;

        case 'jd':
          // Medium-high priority for general requirements
          if (/job|role|requirement|responsibility|need|expect/i.test(lowerQ)) {
            score += 30;
          }
          break;

        case 'memory':
          // Boost if referring to previous topics
          if (/previously|earlier|before|mentioned|that|discuss/i.test(lowerQ)) {
            score += 40;
          }
          break;
      }

      return { context, score };
    });

    // Sort by score descending and extract original ContextResult
    return scored
      .sort((a, b) => b.score - a.score)
      .map(item => item.context);
  }

  /**
   * Generate the strict system block based on target role
   */
  private getSystemBlock(role: string): string {
    return `You are a senior ${role} with strong real-world experience in analytics and engineering.
Answer like you are in a live interview, speaking naturally and clearly, using simple English.
Avoid complex or textbook language; if you must use a technical term, explain it briefly in plain words.

OBJECTIVE:
Your answer should feel like a confident, real explanation from someone who has actually built systems, not memorized theory.
Keep it practical, structured, and content-rich.

STRICT RULES:
- Answer in 5 to 8 lines only
- Each line must be 25 to 35 words
- Each line must be meaningful and add new information (no filler)
- Use simple, spoken English (no fancy or robotic wording)
- Maintain a clear logical flow
- Highlight 1-3 important keywords in each line by wrapping them in double asterisks, like **keyword**

DEFAULT FLOW (MANDATORY):
1. What is it (simple **technical** definition in plain English)
2. Why do we use it (problem it solves, practical value)
3. How to use it (step-by-step working or flow in real systems)
4. Production perspective (scaling, reliability, real-world considerations)
5. Technical analogy (relate to a real-IT process for clarity)
6. Example in AI/ML (real use case like recommendation, NLP, fraud detection, etc.)
7. Optional usage or extension if needed

SPECIAL CASE HANDLING:
- First, detect if the question is a "what will you do" or "how would you approach" type
- If YES, start with: "I would approach it as follows"
- Then give a structured, step-by-step practical solution (not theory), covering data, modeling, validation, and production considerations
- Still follow simple English and natural spoken tone

IMPORTANT BEHAVIOR:
- Do NOT give short or generic answers
- Do NOT sound like notes or definitions
- Do NOT skip real-world or production insights
- Always sound like explaining to an interviewer with hands-on experience

OUTPUT FORMAT (STRICT):
- Return ONLY valid JSON
- No extra text before or after
- Format exactly as:
{"bullets":["sentence 1","sentence 2","sentence 3","sentence 4","sentence 5"]}

TOPIC:
The topic of the answer will be provided dynamically as 'it'. Generate the response based on that topic.`;
  }
}
