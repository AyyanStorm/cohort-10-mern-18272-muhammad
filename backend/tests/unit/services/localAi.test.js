import { expect } from 'chai';

import localAi from '../../../src/services/localAi.js';

describe('local AI engine', function () {
  it('summarises without inventing facts and keeps the original sentence order', function () {
    const text =
      'MemoSpace stores notes in MySQL. Notes can have tags and folders. The team ships on Friday. Search uses a full text index. Tags make notes easier to find.';
    const summary = localAi.summarize(text, { maxSentences: 2 });
    expect(summary).to.be.a('string');
    expect(summary.length).to.be.greaterThan(0);
    const sourceSentences = localAi.splitSentences(text);
    for (const sentence of localAi.splitSentences(summary)) {
      expect(sourceSentences).to.include(sentence);
    }
  });

  it('fixes common grammar and typo issues while preserving meaning', function () {
    const fixed = localAi.grammarFix('teh team recieve notes  , and they should share them');
    expect(fixed).to.equal('The team receive notes, and they should share them.');
    const tone = localAi.rewriteTone("we can't ship it today, it's too risky", 'formal');
    expect(tone).to.include('cannot');
    expect(tone).to.include('it is');
  });

  it('redacts PII before content could leave the server', function () {
    const redacted = localAi.redactPII(
      'Email ali@example.com or call +92 300 1234567. Card 4111 1111 1111 1111 password: hunter2',
    );
    expect(redacted).to.not.include('ali@example.com');
    expect(redacted).to.not.include('1234567');
    expect(redacted).to.not.include('4111 1111 1111 1111');
    expect(redacted).to.not.include('hunter2');
    expect(redacted).to.include('[redacted-email]');
  });

  it('extracts actionable tasks with priorities and avoids duplicates', function () {
    const tasks = localAi.extractTasks(
      'Meeting notes\n- [ ] Send the launch email by 2026-12-24\nTODO: Fix urgent login bug\nWe decided to keep the current plan.\n- [ ] Send the launch email by 2026-12-24',
    );
    const titles = tasks.map((task) => task.title);
    expect(titles).to.include('Send the launch email by 2026-12-24');
    expect(titles).to.include('Fix urgent login bug');
    expect(titles.filter((title) => title === 'Send the launch email by 2026-12-24')).to.have.length(1);
    const urgent = tasks.find((task) => task.title === 'Fix urgent login bug');
    expect(urgent.priority).to.equal('urgent');
  });

  it('produces study sets, priorities and document citations deterministically', function () {
    const study = localAi.generateStudy({
      title: 'HTTP caching',
      text: 'HTTP caching stores responses close to the client. A cache hit avoids a full network request. The Cache-Control header controls freshness and revalidation.',
    });
    expect(study.flashcards.length).to.be.greaterThan(0);
    expect(study.quiz.length).to.be.greaterThan(0);
    for (const item of study.quiz) {
      expect(item.options).to.include(item.options[item.answerIndex]);
      expect(item.answerIndex).to.be.within(0, item.options.length - 1);
    }
    expect(study.studyGuide.sections.length).to.be.greaterThan(2);
    expect(study.mindmap.nodes.length).to.be.greaterThan(1);

    const tasks = localAi.prioritizeTasks(
      [
        { id: 1, title: 'Overdue report', priority: 'high', due_date: '2026-01-01', status: 'todo' },
        { id: 2, title: 'Someday idea', priority: 'low', status: 'todo' },
        { id: 3, title: 'Finished task', priority: 'urgent', status: 'completed' },
      ],
      '2026-12-21',
    );
    expect(tasks.map((task) => task.id)).to.deep.equal([1, 2]);
    expect(tasks[0].reason).to.include('overdue');

    const pages = [
      { page: 1, content: 'Pricing starts at twenty dollars per seat for the starter plan.' },
      { page: 2, content: 'Enterprise customers receive single sign on and audit logs.' },
    ];
    const answer = localAi.documentChat('What does the enterprise plan include?', pages);
    expect(answer.answer.toLowerCase()).to.include('single sign on');
    expect(answer.citations[0].page).to.equal(2);
  });

  it('embeds text into stable vectors and finds similar/duplicate notes', function () {
    const a = localAi.embedText('Quarterly budget planning for the design team');
    const b = localAi.embedText('Quarterly budget planning for the design team');
    expect(a).to.deep.equal(b);
    expect(a).to.have.length(64);
    const similar = localAi.similarNotes(
      { id: 1, title: 'Budget planning', content: '<p>Quarterly budget planning for the design team</p>' },
      [
        { id: 2, title: 'Budget planning copy', content: '<p>Quarterly budget planning for the design team</p>' },
        { id: 3, title: 'Garden notes', content: '<p>Tomatoes need watering every morning in summer</p>' },
      ],
    );
    expect(similar[0].noteId).to.equal(2);
    const pairs = localAi.findDuplicatePairs(
      [
        { id: 1, title: 'Budget planning', content: '<p>Quarterly budget planning for the design team</p>' },
        { id: 2, title: 'Budget planning copy', content: '<p>Quarterly budget planning for the design team</p>' },
        { id: 3, title: 'Garden notes', content: '<p>Tomatoes need watering every morning in summer</p>' },
      ],
      0.7,
    );
    expect(pairs).to.have.length(1);
    expect(pairs[0].first.id).to.equal(1);
    expect(pairs[0].second.id).to.equal(2);
  });
});
