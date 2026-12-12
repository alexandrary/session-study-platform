#!/usr/bin/env node
/* Convert the user's RemNote 2.0 Markdown export to a local-import package.
 * Source Markdown is retained verbatim per question. This tool contains no deck data.
 */
const fs = require('node:fs');
const path = require('node:path');

const input = path.resolve(process.argv[2] || 'remnote-incoming/md');
const output = path.resolve(process.argv[3] || 'private-study-data/remnote-idm-01-31.json');
const sourceFiles = fs.readdirSync(input).filter(x => /^IDM_\d{2}\.md$/.test(x)).sort();
if (sourceFiles.length !== 31) throw new Error(`Expected 31 source notes, found ${sourceFiles.length}`);

const levels = [
  ['Ядро', 'core'], ['Понимание', 'understanding'],
  ['Углубление', 'deepening'], ['Синтез', 'synthesis']
];
const clean = s => s.replace(/\s+#\[\[[^\]]+\]\]/g, '').trim();
function parsePage(file, index) {
  const markdown = fs.readFileSync(path.join(input, file), 'utf8');
  const title = markdown.match(/^- ИДМ\s+\d+\.\s+(.+)$/m)?.[1]?.trim();
  if (!title) throw new Error(`No title in ${file}`);
  const lines = markdown.replace(/\r/g, '').split('\n');
  const cards = [];
  let level = levels[0];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const levelMatch = raw.match(/^  - \d+ · ([^:]+):/);
    if (levelMatch) {
      level = levels.find(([label]) => label === levelMatch[1].trim());
      if (!level) throw new Error(`Unknown level "${levelMatch[1]}" in ${file}`);
      continue;
    }
    const cardMatch = raw.match(/^    - (.*)$/);
    if (!cardMatch) continue;
    const sourceLine = i + 1;
    const rawLines = [raw];
    const extras = [];
    let j = i + 1;
    while (j < lines.length && /^(      |\t)/.test(lines[j])) {
      rawLines.push(lines[j]);
      const child = lines[j].trim();
      if (child.includes('Extra Card Detail')) extras.push(clean(child.replace(/#\[\[Extra Card Detail\]\]/g, '')));
      else if (child && !child.startsWith('- ')) extras.push(child);
      j++;
    }
    const rest = clean(cardMatch[1]);
    let front = '', back = '', type = '';
    if (rest.endsWith('>>>')) {
      type = 'multiline';
      front = clean(rest.slice(0, -3));
      back = rawLines.slice(1).map(x => x.trim().replace(/^-\s*/, '')).filter(Boolean).join('\n');
    } else if (rest.includes('>>')) {
      const at = rest.indexOf('>>');
      front = clean(rest.slice(0, at));
      back = clean(rest.slice(at + 2));
      const childBullets = rawLines.slice(1).map(x => x.trim()).filter(x => x.startsWith('- ')).map(x => clean(x.slice(2)));
      type = childBullets.length ? 'structural' : 'basic';
      if (childBullets.length) back = [back, ...childBullets].filter(Boolean).join('\n');
    } else if (rest.includes('<>')) {
      type = 'bidirectional';
      const at = rest.indexOf('<>');
      front = clean(rest.slice(0, at));
      back = clean(rest.slice(at + 2));
    } else if (rest.includes('{{') && rest.includes('}}')) {
      type = 'cloze';
      front = rest.replace(/\{\{([^}]+)\}\}/g, '[…]');
      back = [...rest.matchAll(/\{\{([^}]+)\}\}/g)].map(x => x[1]).join('\n');
    } else {
      continue;
    }
    if (!front || !back) throw new Error(`Empty front/back in ${file}:${sourceLine}`);
    const questionId = `east-${index + 1}`;
    const rawSource = rawLines.join('\n');
    cards.push({
      id: `${questionId}:remnote-v2:${String(cards.length + 1).padStart(3, '0')}`,
      qid: questionId,
      front,
      back,
      level: level[0],
      levelKey: level[1],
      type,
      extraDetails: extras,
      sourceLine,
      raw: rawSource
    });
    i = j - 1;
  }
  return { qid: `east-${index + 1}`, title, sourceMarkdown: markdown, cards };
}

const questions = sourceFiles.map((file, index) => parsePage(file, index));
const count = questions.reduce((n, q) => n + q.cards.length, 0);
const typeCounts = questions.flatMap(q => q.cards).reduce((out, c) => (out[c.type] = (out[c.type] || 0) + 1, out), {});
if (count !== 529) throw new Error(`Expected 529 tasks, parsed ${count}`);
const packageData = {
  schemaVersion: 1,
  source: 'IDM_01-31_RemNote_v2.zip',
  title: 'История Древнего Востока · RemNote 2.0',
  importedAt: new Date().toISOString(),
  questionCount: questions.length,
  taskCount: count,
  typeCounts,
  questions
};
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(packageData, null, 2));
console.log(JSON.stringify({ output, questionCount: questions.length, taskCount: count, typeCounts, bytes: fs.statSync(output).size }, null, 2));
