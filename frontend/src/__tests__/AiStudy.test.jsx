import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import {
  deleteStudyItem,
  generateStudySet,
  listStudyItems,
  planAiDay,
  prioritizeAiTasks,
  saveStudyItem,
  summarizeAiProject,
} from '../api/ai.js';
import { listNotes } from '../api/notes.js';
import { listProjects } from '../api/projects.js';
import AiStudyStudio from '../components/AiStudyStudio.jsx';

jest.mock('../api/ai.js', () => ({
  generateStudySet: jest.fn(),
  listStudyItems: jest.fn(),
  saveStudyItem: jest.fn(),
  deleteStudyItem: jest.fn(),
  planAiDay: jest.fn(),
  prioritizeAiTasks: jest.fn(),
  summarizeAiProject: jest.fn(),
}));
jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn(),
}));
jest.mock('../api/projects.js', () => ({
  listProjects: jest.fn(),
}));

const studySet = {
  title: 'HTTP caching basics',
  flashcards: [{ front: 'What is a cache hit?', back: 'A response served from cache.' }],
  quiz: [{ question: 'What controls freshness?', options: ['Cache-Control', 'Cookies'], answerIndex: 0, explanation: 'Cache-Control sets freshness.' }],
  studyGuide: { title: 'HTTP caching basics', summary: 'Caching basics.', sections: [{ heading: 'Freshness', content: 'Controlled by headers.' }] },
  mindmap: { title: 'HTTP caching basics', nodes: [{ id: 'n0', label: 'Caching' }, { id: 'n1', label: 'Cache-Control' }], edges: [{ id: 'e0', from: 'n0', to: 'n1', label: 'uses' }] },
  meta: { local: true },
  notice: 'Nothing is saved yet.',
};

function renderStudio() {
  return render(
    <MemoryRouter>
      <AiStudyStudio />
    </MemoryRouter>,
  );
}

describe('AiStudyStudio', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listNotes.mockResolvedValue({ notes: [{ id: 5, title: 'HTTP notes', locked: false }] });
    listStudyItems.mockResolvedValue([]);
    listProjects.mockResolvedValue([{ id: 3, name: 'Launch' }]);
    generateStudySet.mockResolvedValue(studySet);
    saveStudyItem.mockResolvedValue({ id: 11, kind: 'flashcards', title: 'HTTP caching basics — Flashcards', noteId: 5 });
    deleteStudyItem.mockResolvedValue({});
    planAiDay.mockResolvedValue({
      date: '2026-12-22',
      summary: 'Focus on the overdue report first.',
      priorities: [{ id: 1, title: 'Overdue high report', reason: 'Past due', score: 90 }],
      blocks: [{ start: '2026-12-22T09:00:00.000Z', end: '2026-12-22T09:30:00.000Z', title: 'Overdue high report', kind: 'task', reason: 'deep work' }],
      notice: 'This plan is a suggestion only.',
    });
    prioritizeAiTasks.mockResolvedValue({
      items: [{ id: 1, title: 'Overdue high report', priority: 'high', reason: 'Past due', score: 90 }],
      notice: 'Priorities are suggestions only.',
    });
    summarizeAiProject.mockResolvedValue({ projectId: 3, title: 'Launch', summary: 'Launch is on track.', stats: { total: 2, done: 1, active: 1, overdue: 0, progress: 50 }, notice: 'nothing is modified' });
  });

  it('generates a study set, saves a part and deletes a saved item', async () => {
    const user = userEvent.setup();
    renderStudio();
    await waitFor(() => expect(listNotes).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByLabelText('Note')).toHaveValue('5'));

    await user.click(screen.getByRole('button', { name: /generate study set/i }));
    await waitFor(() => expect(generateStudySet).toHaveBeenCalledWith(expect.objectContaining({ noteId: 5 })));
    expect(await screen.findByText('What is a cache hit?')).toBeInTheDocument();
    expect(screen.getByText(/What controls freshness/)).toBeInTheDocument();
    expect(saveStudyItem).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /save flashcards/i }));
    await waitFor(() =>
      expect(saveStudyItem).toHaveBeenCalledWith(expect.objectContaining({ kind: 'flashcards', noteId: 5, data: { flashcards: studySet.flashcards } })),
    );
    expect(await screen.findByText('HTTP caching basics — Flashcards')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await waitFor(() => expect(deleteStudyItem).toHaveBeenCalledWith(11));
  });

  it('plans a day, prioritises tasks and summarises a project without mutating', async () => {
    const user = userEvent.setup();
    renderStudio();
    await waitFor(() => expect(screen.getByLabelText('Project summary')).toHaveValue('3'));

    await user.click(screen.getByRole('button', { name: /plan my day/i }));
    expect(await screen.findByText(/Focus on the overdue report first/)).toBeInTheDocument();
    expect(screen.getAllByText('Overdue high report').length).toBeGreaterThan(0);
    expect(planAiDay).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));

    await user.click(screen.getByRole('button', { name: /prioritize my tasks/i }));
    await waitFor(() => expect(prioritizeAiTasks).toHaveBeenCalled());
    expect(await screen.findByText(/Priorities are suggestions only/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /summarize project/i }));
    expect(await screen.findByText(/Launch is on track/)).toBeInTheDocument();
    expect(screen.getByText(/Progress 50%/)).toBeInTheDocument();
    expect(summarizeAiProject).toHaveBeenCalledWith('3');
  });
});
