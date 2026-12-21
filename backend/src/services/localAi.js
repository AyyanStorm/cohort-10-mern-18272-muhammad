// Deterministic, offline AI fallback. It never calls a network provider and
// never invents facts outside the supplied text; every function is small
// enough to unit test. When an OpenAI-compatible key is configured the AI
// platform sends prompts to that provider instead, and keeps these functions
// as a safe local fallback for provider failures or missing configuration.

const STOPWORDS = new Set(
  `a about above after again against all am an and any are aren't as at be because been before being below between both but by can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves will just also really very much many make makes made using use used get gets got`.split(
    /\s+/,
  ),
);

const TYPO_FIXES = {
  teh: 'the',
  adn: 'and',
  recieve: 'receive',
  recieved: 'received',
  seperate: 'separate',
  definately: 'definitely',
  occured: 'occurred',
  wich: 'which',
  thier: 'their',
  alot: 'a lot',
  becuase: 'because',
  untill: 'until',
  enviroment: 'environment',
  accomodate: 'accommodate',
  arguement: 'argument',
  calender: 'calendar',
  neccessary: 'necessary',
  occassion: 'occasion',
  publically: 'publicly',
  writting: 'writing',
};

const CONTRACTIONS = {
  "can't": 'cannot',
  "won't": 'will not',
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "hasn't": 'has not',
  "haven't": 'have not',
  "hadn't": 'had not',
  "couldn't": 'could not',
  "shouldn't": 'should not',
  "wouldn't": 'would not',
  "I'm": 'I am',
  "I've": 'I have',
  "I'll": 'I will',
  "I'd": 'I would',
  "we're": 'we are',
  "we've": 'we have',
  "we'll": 'we will',
  "they're": 'they are',
  "they've": 'they have',
  "it's": 'it is',
  "that's": 'that is',
  "let's": 'let us',
};

const FORMAL_WORDS = {
  stuff: 'materials',
  things: 'items',
  guys: 'team',
  kinda: 'somewhat',
  sorta: 'somewhat',
  awesome: 'excellent',
  huge: 'significant',
  big: 'substantial',
  got: 'received',
  get: 'obtain',
  lots: 'many',
};

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function splitSentences(text) {
  const clean = cleanText(text);
  if (!clean) return [];
  return clean
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"'([])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

export function tokenize(text) {
  return (String(text ?? '')
    .toLowerCase()
    .match(/[a-z0-9][a-z0-9'-]*/g) ?? [])
    .map((word) => word.replace(/^['-]+|['-]+$/g, ''))
    .filter((word) => word.length >= 2 && !STOPWORDS.has(word));
}

export function keywords(text, limit = 8) {
  const counts = new Map();
  for (const token of tokenize(text)) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  const words = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return words.slice(0, limit).map(([word, count]) => ({ word, count }));
}

export function summarize(text, { maxSentences = 3, maxChars = 900 } = {}) {
  const sentences = splitSentences(text);
  if (sentences.length <= maxSentences) {
    return sentences.join(' ').slice(0, maxChars);
  }
  const counts = new Map();
  for (const token of tokenize(text)) counts.set(token, (counts.get(token) ?? 0) + 1);
  const scored = sentences.map((sentence, index) => {
    const words = tokenize(sentence);
    const score = words.reduce((total, word) => total + (counts.get(word) ?? 0), 0) / Math.max(6, Math.sqrt(words.length));
    return { sentence, index, score };
  });
  const chosen = scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, maxSentences)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.sentence);
  return chosen.join(' ').slice(0, maxChars);
}

export function firstMeaningfulTitle(text, fallback = 'AI draft') {
  const firstSentence = splitSentences(text)[0] ?? cleanText(text);
  if (!firstSentence) return fallback;
  const words = firstSentence.replace(/[.!?]+$/, '').split(/\s+/).slice(0, 8);
  const title = words.join(' ').replace(/[,;:]+$/, '');
  return title.length > 60 ? `${title.slice(0, 57)}...` : title || fallback;
}

export function redactPII(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Email addresses, phone numbers, long card/ID-like digit runs and simple
  // "password: ..." pairs are replaced before content can leave the server to
  // a remote provider (local mode never leaves the server at all).
  text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]');
  text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, '[redacted-card]');
  text = text.replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 8 ? '[redacted-number]' : match;
  });
  text = text.replace(/\b(password|passcode|api[_-]?key|token|secret)\s*[:=]\s*\S+/gi, '$1: [redacted]');
  return text;
}

function preserveLeadingCapital(original, replacement) {
  if (/^[A-Z]/.test(original) && /^[a-z]/.test(replacement)) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function applyWordMap(text, map, caseSensitive = false) {
  let output = text;
  const keys = Object.keys(map).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = caseSensitive
      ? new RegExp(`\\b${escaped}\\b`, 'g')
      : new RegExp(`\\b${escaped}\\b`, 'gi');
    output = output.replace(regex, (match) => preserveLeadingCapital(match, map[key]));
  }
  return output;
}

export function grammarFix(text) {
  let output = String(text ?? '').replace(/\r\n/g, '\n');
  output = applyWordMap(output, TYPO_FIXES, false);
  output = output
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/([,.;:!?])(?=[A-Za-z])/g, '$1 ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.!?])/g, '$1')
    .replace(/([.!?])\s*([a-z])/g, (match, punctuation, letter) => `${punctuation} ${letter.toUpperCase()}`);
  output = output
    .split(/\n+/)
    .map((line) => line.replace(/^(\s*)([a-z])/, (match, space, letter) => `${space}${letter.toUpperCase()}`))
    .join('\n')
    .trim();
  if (output && !/[.!?]["')\]]?$/.test(output)) output += '.';
  return output;
}

export function rewriteTone(text, tone = 'professional') {
  const clean = String(text ?? '').replace(/[ \t]+/g, ' ').trim();
  if (!clean) return '';
  if (tone === 'concise') return summarize(clean, { maxSentences: 2, maxChars: 420 });
  if (tone === 'friendly') {
    let output = clean;
    for (const [formal, casual] of Object.entries({
      cannot: "can't",
      'do not': "don't",
      'will not': "won't",
      'it is': "it's",
      'that is': "that's",
      'we are': "we're",
      'I am': "I'm",
      'you are': "you're",
    })) {
      output = output.replace(new RegExp(`\\b${formal}\\b`, 'gi'), (match) => preserveLeadingCapital(match, casual));
    }
    return output;
  }
  if (tone === 'direct') {
    return summarize(clean, { maxSentences: 3, maxChars: 520 });
  }
  if (tone === 'formal') {
    return applyWordMap(applyWordMap(clean, CONTRACTIONS, true), FORMAL_WORDS, false);
  }
  // Default: professional. Expand contractions and swap casual words while
  // leaving the author's meaning and sentence order intact.
  return grammarFix(applyWordMap(applyWordMap(clean, CONTRACTIONS, true), FORMAL_WORDS, false));
}

export function expandText(text) {
  const clean = String(text ?? '').trim();
  if (!clean) return '';
  const sentences = splitSentences(clean);
  const terms = keywords(clean, 3).map((entry) => entry.word);
  const subject = terms.length ? terms.join(', ') : 'this topic';
  const extra = `To build on this, the key ideas are ${subject}. In practice, spelling out the next step and the reason behind it makes the writing clearer and easier to act on.`;
  if (sentences.length === 0) return extra;
  return `${sentences.join(' ')} ${extra}`;
}

export function shortenText(text) {
  return summarize(text, { maxSentences: 1, maxChars: 240 });
}

export function translateText(text, language = 'spanish') {
  const clean = cleanText(text);
  if (!clean) return '';
  const target = String(language || '').toLowerCase();
  // The local fallback only supports a small phrasebook; anything else is
  // routed to the remote provider by the AI platform when configured.
  const phrases = {
    spanish: {
      hello: 'hola',
      'thank you': 'gracias',
      'good morning': 'buenos días',
      'good night': 'buenas noches',
      please: 'por favor',
      yes: 'sí',
      no: 'no',
      today: 'hoy',
      tomorrow: 'mañana',
      'the meeting': 'la reunión',
      'the project': 'el proyecto',
      'let us': 'vamos a',
    },
    french: {
      hello: 'bonjour',
      'thank you': 'merci',
      'good morning': 'bonjour',
      'good night': 'bonne nuit',
      please: "s'il vous plaît",
      yes: 'oui',
      no: 'non',
      today: "aujourd'hui",
      tomorrow: 'demain',
      'the meeting': 'la réunion',
      'the project': 'le projet',
      'let us': 'allons',
    },
    urdu: {
      hello: 'سلام',
      'thank you': 'شکریہ',
      'good morning': 'صبح بخیر',
      'good night': 'شب بخیر',
      please: 'براہ کرم',
      yes: 'ہاں',
      no: 'نہیں',
      today: 'آج',
      tomorrow: 'کل',
      'the meeting': 'میٹنگ',
      'the project': 'پروجیکٹ',
    },
  };
  const table = phrases[target];
  if (!table) return '';
  const matches = Object.keys(table).filter((key) => new RegExp(`\\b${key}\\b`, 'i').test(clean));
  if (matches.length === 0) return '';
  let output = clean;
  for (const key of matches) {
    output = output.replace(new RegExp(`\\b${key}\\b`, 'gi'), table[key]);
  }
  return output;
}

export function generateOutline(prompt, title = '') {
  const clean = cleanText(prompt);
  const terms = keywords(clean, 5).map((entry) => entry.word);
  const subject = terms.length ? terms.slice(0, 3).join(' ') : 'new note';
  const draftTitle = title?.trim() || firstMeaningfulTitle(clean, `Outline: ${subject}`);
  const points = [];
  if (terms.length) {
    points.push(`Define the scope: what ${subject} means here and what is out of scope.`);
    points.push(`List the key details already known about ${subject}.`);
    points.push('Add supporting examples, links and open questions to revisit.');
  } else {
    points.push('Capture the main idea in one or two sentences.');
    points.push('Add supporting details and examples.');
    points.push('List open questions and next steps.');
  }
  const content = `<h2>Overview</h2><p>${escapeHtml(clean || 'Outline generated from this prompt.')}</p><h2>Key points</h2><ul>${points
    .map((point) => `<li>${escapeHtml(point)}</li>`)
    .join('')}</ul><h2>Next steps</h2><ul><li>Review and fill in the details.</li><li>Link related notes and add a tag.</li></ul>`;
  return { title: draftTitle, content };
}

export function applyWritingAction({ action, text, tone = 'professional', language = 'english', instruction = '' }) {
  const clean = String(text ?? '');
  switch (action) {
    case 'summarize':
      return summarize(clean, { maxSentences: 4, maxChars: 1200 });
    case 'rewrite':
      return rewriteTone(clean, tone);
    case 'grammar':
      return grammarFix(clean);
    case 'tone':
      return rewriteTone(clean, tone);
    case 'translate': {
      const translated = translateText(clean, language);
      if (!translated) {
        return { needsProvider: true };
      }
      return translated;
    }
    case 'expand':
      return expandText(clean);
    case 'shorten':
      return shortenText(clean);
    case 'outline': {
      const draft = generateOutline(clean);
      return `${draft.title}\n\n${draft.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`;
    }
    case 'custom': {
      if (!instruction || !instruction.trim()) return summarize(clean, { maxSentences: 3, maxChars: 900 });
      return rewriteTone(clean, 'professional');
    }
    default:
      return clean;
  }
}

// ---------------------------------------------------------------------------
// Extraction & meetings
// ---------------------------------------------------------------------------

export function extractTasks(text) {
  const items = [];
  const seen = new Set();
  const trigger = /\b(todo|to-do|task|action item|action:|need to|needs to|should|must|follow up|remember to|don't forget to|deadline)\b/i;
  const checkbox = /^\s*(?:[-*•]\s*)?\[[ xX]\]\s+/;
  const rawLines = String(text ?? '').split(/\n+/);
  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index];
    const isCheckbox = checkbox.test(raw);
    const cleaned = raw.replace(/^\s*[-*•▪]\s*/, '').replace(/^\s*\[[ xX]\]\s*/, '').trim();
    if (!cleaned) continue;
    let title = '';
    if (isCheckbox) {
      title = cleaned.replace(/^\[[ xX]\]\s*/, '');
    } else if (trigger.test(cleaned)) {
      const match = cleaned.match(/\b(?:todo|to-do|task|action item|action:|need to|needs to|should|must|follow up|remember to|don't forget to|deadline)\b[:\s-]*(.*)$/i);
      title = (match?.[1] ?? cleaned).trim();
    } else if (/^[-*•▪]\s+/.test(raw) && /^[A-Z][^.!?]{2,90}$/.test(cleaned)) {
      title = cleaned;
    }
    if (!title || title.length < 3) continue;
    title = title.replace(/^(?:to\s+)/i, '').replace(/[.;]+$/, '');
    if (title.length > 140) title = `${title.slice(0, 137)}...`;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const lower = title.toLowerCase();
    let priority = 'medium';
    if (/\b(urgent|asap|critical|blocker|today|immediately)\b/.test(lower)) priority = 'urgent';
    else if (/\b(high|important|priority|soon|tomorrow)\b/.test(lower)) priority = 'high';
    else if (/\b(low|someday|later|optional)\b/.test(lower)) priority = 'low';
    const dateMatch = cleaned.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    items.push({
      title,
      description: '',
      priority,
      dueDate: dateMatch?.[1] ?? null,
      sourceQuote: cleaned.slice(0, 240),
    });
    if (items.length >= 20) break;
  }
  return items;
}

export function meetingSummary(text) {
  const raw = String(text ?? '');
  const lines = raw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const attendees = [];
  const decisions = [];
  const actionItems = [];
  for (const line of lines) {
    const attendeeMatch = line.match(/^(?:attendees|participants|present|people)\s*[:]\s*-?\s*(.+)$/i);
    if (attendeeMatch) {
      for (const name of attendeeMatch[1].split(/[,;]|\band\b/i).map((part) => part.trim()).filter(Boolean)) {
        if (!attendees.includes(name)) attendees.push(name);
      }
    }
    const decisionMatch = line.match(/\b(?:decided|agreed|decision|approved|confirmed)\b[:\s-]*(.*)$/i);
    if (decisionMatch && decisionMatch[1].trim()) {
      const decision = decisionMatch[1].trim().replace(/[.;]+$/, '');
      if (!decisions.includes(decision)) decisions.push(decision);
    }
  }
  actionItems.push(...extractTasks(raw));
  const summary = summarize(raw.replace(/^(?:attendees|participants|present)\s*[:-].*$/gim, ''), {
    maxSentences: 4,
    maxChars: 1000,
  });
  return {
    summary: summary || 'No meeting content was provided.',
    attendees,
    decisions,
    actionItems,
    keyPoints: splitSentences(raw).filter((s) => s.length > 25).slice(0, 5),
  };
}

export function organizeNotes(text) {
  const clean = String(text ?? '').trim();
  const title = firstMeaningfulTitle(clean, 'Organized notes');
  const lines = clean
    .split(/\n+/)
    .map((line) => line.trim().replace(/^[-*•]\s*/, ''))
    .filter(Boolean);
  const actions = extractTasks(clean).map((item) => item.title);
  const questions = lines.filter((line) => /\?$/.test(line) || /\b(open question|question|unclear|tbd)\b/i.test(line));
  const keyPoints = lines
    .filter((line) => !actions.includes(line) && !questions.includes(line))
    .slice(0, 10);
  const summary = summarize(clean, { maxSentences: 3, maxChars: 700 });
  const content = [
    '<h2>Summary</h2>',
    `<p>${escapeHtml(summary || 'No content was provided.')}</p>`,
    '<h2>Key points</h2>',
    keyPoints.length
      ? `<ul>${keyPoints.map((point) => `<li>${escapeHtml(point)}</li>`).join('')}</ul>`
      : '<p>No key points captured yet.</p>',
    '<h2>Action items</h2>',
    actions.length
      ? `<ul>${actions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
      : '<p>No action items found.</p>',
    '<h2>Open questions</h2>',
    questions.length
      ? `<ul>${questions.map((question) => `<li>${escapeHtml(question)}</li>`).join('')}</ul>`
      : '<p>No open questions found.</p>',
  ].join('');
  return { title, content };
}

export function audioSummary(text, { speakerSegments = [] } = {}) {
  const clean = String(text ?? '');
  const summary = summarize(clean, { maxSentences: 4, maxChars: 900 }) || 'This recording has no transcript text yet.';
  const actionItems = extractTasks(clean);
  const keyPoints = splitSentences(clean).filter((sentence) => sentence.length > 25).slice(0, 5);
  const speakers = [...new Set(speakerSegments.map((segment) => segment.speaker).filter(Boolean))];
  return { summary, keyPoints, actionItems, speakers };
}

// ---------------------------------------------------------------------------
// Study tools & planning
// ---------------------------------------------------------------------------

function pickKeyTerm(sentence, terms) {
  const tokens = tokenize(sentence);
  const found = tokens.find((token) => terms.includes(token)) ?? tokens.sort((a, b) => b.length - a.length)[0];
  return found ?? null;
}

export function generateStudy({ text, title = '' }) {
  const clean = String(text ?? '').trim();
  const sentences = splitSentences(clean).filter((sentence) => sentence.length > 20);
  const terms = keywords(clean, 12).map((entry) => entry.word);
  const noteTitle = title?.trim() || firstMeaningfulTitle(clean, 'Study set');

  const flashcards = [];
  for (const sentence of sentences) {
    const definition = sentence.match(/^(.{2,60}?)\s+(?:is|are|means|refers to|describes)\s+(.{5,})$/i);
    if (definition) {
      flashcards.push({ front: `What ${definition[1].trim().toLowerCase()}?`, back: definition[2].trim() });
    } else {
      const term = pickKeyTerm(sentence, terms);
      if (term) {
        const masked = sentence.replace(new RegExp(term, 'i'), '_____');
        flashcards.push({ front: `Fill in the blank: ${masked}`, back: term });
      }
    }
    if (flashcards.length >= 12) break;
  }
  if (flashcards.length === 0 && clean) {
    flashcards.push({ front: `Summarize: ${noteTitle}`, back: summarize(clean, { maxSentences: 2, maxChars: 420 }) });
  }

  const quiz = [];
  for (const sentence of sentences.slice(0, 10)) {
    const term = pickKeyTerm(sentence, terms);
    if (!term || terms.length < 2) continue;
    const distractors = terms.filter((word) => word.toLowerCase() !== term.toLowerCase()).slice(0, 3);
    if (distractors.length < 1) continue;
    const options = [term, ...distractors].sort(() => 0.5 - ((sentence.length + term.length) % 7) / 14);
    // deterministic shuffle: rotate by sentence length instead of relying only on sort
    const rotation = sentence.length % options.length;
    const rotated = [...options.slice(rotation), ...options.slice(0, rotation)];
    const answerIndex = rotated.indexOf(term);
    const prompt = sentence.replace(new RegExp(term, 'i'), '_____');
    quiz.push({
      question: prompt,
      options: rotated,
      answerIndex: answerIndex < 0 ? 0 : answerIndex,
      explanation: sentence,
    });
    if (quiz.length >= 8) break;
  }

  const headings = [...clean.matchAll(/^#{1,3}\s+(.+)$/gm)].map((match) => match[1].trim());
  const summary = summarize(clean, { maxSentences: 4, maxChars: 1000 });
  const studyGuide = {
    title: noteTitle,
    summary,
    keyTerms: terms.slice(0, 8),
    sections: [
      { heading: 'Summary', content: summary || 'No content was provided.' },
      { heading: 'Key terms', content: terms.slice(0, 8).map((word) => `• ${word}`).join('\n') || 'No key terms found.' },
      { heading: 'Key ideas', content: sentences.slice(0, 6).map((sentence) => `• ${sentence}`).join('\n') || 'No key ideas found.' },
      ...(headings.length
        ? [{ heading: 'Section outline', content: headings.map((heading) => `• ${heading}`).join('\n') }]
        : []),
      {
        heading: 'Questions to review',
        content: quiz.map((item, index) => `${index + 1}. ${item.question}`).join('\n') || 'Write three questions from your notes and answer them from memory.',
      },
    ],
  };

  const root = { id: 'n0', label: noteTitle, x: 420, y: 30, color: 'orange' };
  const branches = terms.slice(0, 7).map((word, index) => ({
    id: `n${index + 1}`,
    label: word,
    x: 80 + (index % 4) * 220,
    y: 180 + Math.floor(index / 4) * 130,
    color: ['blue', 'green', 'purple', 'amber', 'red', 'gray', 'orange'][index % 7],
  }));
  const mindmap = {
    title: noteTitle,
    nodes: [root, ...branches],
    edges: branches.map((node, index) => ({ id: `e${index + 1}`, from: root.id, to: node.id, label: 'includes' })),
  };

  return { title: noteTitle, flashcards, quiz, studyGuide, mindmap };
}

export function prioritizeTasks(tasks, today = new Date().toISOString().slice(0, 10)) {
  const priorityWeight = { urgent: 40, high: 30, medium: 18, low: 8, none: 4 };
  const now = new Date(`${today}T00:00:00.000Z`).getTime();
  return (tasks ?? [])
    .filter((task) => task && !['completed', 'archived'].includes(task.status) && !task.deleted_at && !task.archived_at)
    .map((task) => {
      let score = priorityWeight[task.priority] ?? 4;
      const reasons = [];
      if (task.due_date) {
        const due = new Date(`${String(task.due_date).slice(0, 10)}T00:00:00.000Z`).getTime();
        const days = Math.round((due - now) / 86400000);
        if (days < 0) {
          score += 35 + Math.min(20, Math.abs(days) * 5);
          reasons.push(`overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`);
        } else if (days === 0) {
          score += 28;
          reasons.push('due today');
        } else if (days <= 2) {
          score += 18;
          reasons.push(`due in ${days} day${days === 1 ? '' : 's'}`);
        } else if (days <= 7) {
          score += 8;
          reasons.push(`due in ${days} days`);
        }
      }
      if (task.project_id) {
        score += 4;
        reasons.push('part of a project');
      }
      if (task.status === 'in_progress') {
        score += 6;
        reasons.push('already in progress');
      }
      if (!reasons.length) reasons.push(`priority: ${task.priority || 'none'}`);
      return {
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority || 'none',
        dueDate: task.due_date ?? null,
        projectId: task.project_id ?? null,
        score: Math.round(score),
        reason: reasons.join('; '),
      };
    })
    .sort((a, b) => b.score - a.score || String(a.dueDate ?? '9999').localeCompare(String(b.dueDate ?? '9999')) || String(a.title).localeCompare(String(b.title)));
}

export function dailyPlan({ date, tasks = [], events = [], goals = [] }) {
  const priorities = prioritizeTasks(tasks, date).slice(0, 6);
  const parseDate = (value) => {
    if (!value) return null;
    if (value instanceof Date) return value;
    const text = String(value);
    const parsed = new Date(text.includes('T') ? text : `${text.replace(' ', 'T')}Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };
  const dayEvents = events
    .filter((event) => {
      const parsed = parseDate(event.start_at);
      return parsed && parsed.toISOString().slice(0, 10) === date;
    })
    .sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
  const blocks = [];
  for (const event of dayEvents) {
    blocks.push({
      start: String(event.start_at),
      end: String(event.end_at),
      title: event.title,
      kind: 'event',
      reason: 'fixed calendar event',
    });
  }
  const sortedEvents = [...dayEvents].sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
  let cursorMinutes = 9 * 60;
  const busy = sortedEvents
    .map((event) => {
      const start = parseDate(event.start_at);
      const end = parseDate(event.end_at);
      if (!start || !end) return null;
      return [start.getUTCHours() * 60 + start.getUTCMinutes(), end.getUTCHours() * 60 + end.getUTCMinutes()];
    })
    .filter(Boolean);
  for (const priority of priorities.slice(0, 4)) {
    const length = priority.priority === 'urgent' ? 45 : 30;
    let start = cursorMinutes;
    for (let guard = 0; guard < 16; guard += 1) {
      const clash = busy.find(([busyStart, busyEnd]) => start < busyEnd && start + length > busyStart);
      if (!clash) break;
      start = clash[1];
    }
    const end = Math.min(start + length, 20 * 60);
    const pad = (minutes) => {
      const h = Math.floor(minutes / 60) % 24;
      const m = minutes % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };
    blocks.push({
      start: `${date}T${pad(start)}:00.000Z`,
      end: `${date}T${pad(end)}:00.000Z`,
      title: priority.title,
      kind: 'task',
      taskId: priority.id,
      reason: priority.reason,
    });
    cursorMinutes = end + 10;
    if (cursorMinutes >= 20 * 60) break;
  }
  blocks.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const openGoals = goals.filter((goal) => !goal.completed).length;
  const summaryParts = [
    `${priorities.length} active task${priorities.length === 1 ? '' : 's'}`,
    `${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}`,
    `${openGoals} open goal${openGoals === 1 ? '' : 's'}`,
  ];
  const summary = priorities.length
    ? `Focus first on “${priorities[0].title}” (${priorities[0].reason}). Today has ${summaryParts.join(', ')}.`
    : `No active tasks yet — today has ${summaryParts.join(', ')}. Capture or schedule one important outcome.`;
  return {
    date,
    summary,
    priorities,
    blocks,
    goals: goals.map((goal) => ({ id: goal.id, title: goal.title, completed: Boolean(goal.completed) })),
  };
}

export function projectSummary(project, tasks = [], activity = []) {
  const total = tasks.length;
  const done = tasks.filter((task) => task.status === 'completed').length;
  const active = tasks.filter((task) => task.status !== 'completed' && !task.deleted_at).length;
  const overdue = tasks.filter(
    (task) =>
      task.status !== 'completed' &&
      task.due_date &&
      String(task.due_date).slice(0, 10) < new Date().toISOString().slice(0, 10),
  ).length;
  const highPriority = tasks.filter((task) => task.status !== 'completed' && ['urgent', 'high'].includes(task.priority)).length;
  const progress = total ? Math.round((done / total) * 100) : 0;
  const lines = [
    `${project.name} is ${project.status || 'active'} with ${progress}% of tasks completed (${done}/${total}).`,
    active ? `${active} task${active === 1 ? ' is' : 's are'} still active${overdue ? `, ${overdue} overdue` : ''}.` : 'There are no active tasks left.',
    highPriority ? `${highPriority} high-priority task${highPriority === 1 ? ' needs' : 's need'} attention.` : 'No high-priority tasks are waiting.',
  ];
  if (project.deadline) lines.push(`Deadline: ${String(project.deadline).slice(0, 10)}.`);
  if (activity?.length) lines.push(`Latest activity: ${activity[0].summary || activity[0].action || activity[0].type || 'project update'}.`);
  return {
    projectId: project.id,
    title: project.name,
    summary: lines.join(' '),
    stats: { total, done, active, overdue, highPriority, progress },
    highlights: tasks
      .filter((task) => task.status !== 'completed')
      .slice(0, 5)
      .map((task) => ({ id: task.id, title: task.title, status: task.status, priority: task.priority, dueDate: task.due_date ?? null })),
  };
}

// ---------------------------------------------------------------------------
// Retrieval & embeddings
// ---------------------------------------------------------------------------

export function chunkText(text, { size = 900, overlap = 100 } = {}) {
  const clean = cleanText(text);
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(clean.length, start + size);
    if (end < clean.length) {
      const boundary = clean.lastIndexOf('. ', end);
      const space = clean.lastIndexOf(' ', end);
      const cut = boundary > start + size * 0.5 ? boundary + 1 : space > start + size * 0.5 ? space : end;
      end = cut;
    }
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks.filter(Boolean);
}

export function embedText(text, dimensions = 64) {
  const vector = new Array(dimensions).fill(0);
  const tokens = tokenize(text);
  if (tokens.length === 0) return vector;
  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i += 1) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const index = Math.abs(hash) % dimensions;
    vector[index] += (hash & 1) === 0 ? 1 : -0.7;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => Number((value / norm).toFixed(5)));
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

export function lexicalOverlap(query, text) {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return 0;
  const textTokens = new Set(tokenize(text));
  let hits = 0;
  for (const token of queryTokens) {
    if (textTokens.has(token)) hits += 1;
  }
  return hits / queryTokens.length;
}

export function rankChunks(query, chunks, { limit = 5, minScore = 0.05 } = {}) {
  const queryVector = embedText(query);
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return [];
  return chunks
    .map((chunk) => {
      const embedding = chunk.embedding ?? embedText(chunk.content);
      const semantic = cosineSimilarity(queryVector, embedding);
      const lexical = lexicalOverlap(query, chunk.content);
      const score = lexical * 0.65 + Math.max(0, semantic) * 0.35;
      return { ...chunk, score: Number(score.toFixed(4)) };
    })
    .filter((chunk) => chunk.score >= minScore)
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, limit);
}

function bestSentences(question, text, max = 2) {
  const sentences = splitSentences(text);
  if (!sentences.length) return [];
  const terms = new Set(tokenize(question));
  const scored = sentences.map((sentence, index) => {
    const tokens = tokenize(sentence);
    const matches = tokens.filter((token) => terms.has(token)).length;
    const score = matches + (terms.size ? matches / terms.size : 0) - index * 0.001;
    return { sentence, index, score };
  });
  return scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, max)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.sentence);
}

export function askNotes(question, chunks) {
  const ranked = rankChunks(question, chunks, { limit: 5 });
  if (!ranked.length) {
    return {
      answer: "I couldn't find anything relevant in your notes for that question.",
      citations: [],
    };
  }
  const pieces = [];
  const citations = [];
  const seen = new Set();
  for (const chunk of ranked) {
    const sentences = bestSentences(question, chunk.content, 2);
    if (!sentences.length) continue;
    pieces.push(sentences.join(' '));
    const key = `${chunk.noteId}:${chunk.chunkIndex}`;
    if (!seen.has(key)) {
      seen.add(key);
      citations.push({
        noteId: chunk.noteId,
        title: chunk.title,
        snippet: sentences.join(' ').slice(0, 260),
        chunkIndex: chunk.chunkIndex,
        score: chunk.score,
      });
    }
    if (citations.length >= 3) break;
  }
  if (!pieces.length) {
    return {
      answer: 'The closest notes mention related terms, but no sentence directly answers that question. Try rephrasing it.',
      citations: ranked.slice(0, 2).map((chunk) => ({
        noteId: chunk.noteId,
        title: chunk.title,
        snippet: chunk.content.slice(0, 220),
        chunkIndex: chunk.chunkIndex,
        score: chunk.score,
      })),
    };
  }
  return { answer: pieces.join(' ').slice(0, 1400), citations };
}

export function documentChat(question, pages) {
  const ranked = rankChunks(question, pages, { limit: 4 });
  if (!ranked.length) {
    return {
      answer: "I couldn't find that in this document. Try asking about something mentioned in its extracted text.",
      citations: [],
    };
  }
  const parts = [];
  const citations = [];
  for (const page of ranked) {
    const sentences = bestSentences(question, page.content, 2);
    if (!sentences.length) continue;
    parts.push(sentences.join(' '));
    citations.push({
      page: page.page,
      excerpt: sentences.join(' ').slice(0, 260),
      score: page.score,
    });
    if (citations.length >= 3) break;
  }
  return {
    answer: parts.length ? parts.join(' ').slice(0, 1400) : "This document doesn't seem to answer that question directly.",
    citations,
  };
}

export function similarNotes(note, others, limit = 5) {
  const baseText = `${note.title ?? ''} ${note.content ?? ''}`;
  const baseVector = embedText(baseText);
  const baseTerms = new Set(tokenize(baseText));
  const scored = [];
  for (const other of others) {
    if (Number(other.id) === Number(note.id)) continue;
    const otherText = `${other.title ?? ''} ${other.content ?? ''}`;
    const cos = Math.max(0, cosineSimilarity(baseVector, embedText(otherText)));
    const otherTerms = new Set(tokenize(otherText));
    let shared = 0;
    for (const term of baseTerms) if (otherTerms.has(term)) shared += 1;
    const union = baseTerms.size + otherTerms.size - shared || 1;
    const jaccard = shared / union;
    const score = Number((cos * 0.55 + jaccard * 0.45).toFixed(4));
    if (score > 0) {
      scored.push({
        noteId: other.id,
        title: other.title,
        snippet: cleanText(other.content).slice(0, 220),
        score,
        sharedTerms: [...baseTerms].filter((term) => otherTerms.has(term)).slice(0, 6),
      });
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function findDuplicatePairs(notes, threshold = 0.62) {
  const pairs = [];
  const prepared = notes.map((note) => {
    const text = `${note.title ?? ''} ${note.content ?? ''}`;
    return { note, text, vector: embedText(text), terms: new Set(tokenize(text)) };
  });
  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      const a = prepared[i];
      const b = prepared[j];
      const cos = Math.max(0, cosineSimilarity(a.vector, b.vector));
      let shared = 0;
      for (const term of a.terms) if (b.terms.has(term)) shared += 1;
      const union = a.terms.size + b.terms.size - shared || 1;
      const jaccard = shared / union;
      const score = Number((cos * 0.55 + jaccard * 0.45).toFixed(4));
      if (score >= threshold) {
        pairs.push({
          first: { id: a.note.id, title: a.note.title },
          second: { id: b.note.id, title: b.note.title },
          similarity: score,
        });
      }
    }
  }
  return pairs.sort((a, b) => b.similarity - a.similarity).slice(0, 20);
}

export default {
  STOPWORDS,
  escapeHtml,
  cleanText,
  splitSentences,
  tokenize,
  keywords,
  summarize,
  firstMeaningfulTitle,
  redactPII,
  grammarFix,
  rewriteTone,
  expandText,
  shortenText,
  translateText,
  generateOutline,
  applyWritingAction,
  extractTasks,
  meetingSummary,
  organizeNotes,
  audioSummary,
  generateStudy,
  prioritizeTasks,
  dailyPlan,
  projectSummary,
  chunkText,
  embedText,
  cosineSimilarity,
  lexicalOverlap,
  rankChunks,
  askNotes,
  documentChat,
  similarNotes,
  findDuplicatePairs,
};
