export const BUILTIN_TEMPLATES = [
  {
    id: 'builtin-meeting',
    name: 'Meeting notes',
    title: 'Meeting notes',
    content:
      '<h2>Attendees</h2><p></p><h2>Agenda</h2><ul><li></li></ul><h2>Notes</h2><p></p><h2>Action items</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p></p></li></ul>',
  },
  {
    id: 'builtin-daily',
    name: 'Daily journal',
    title: 'Daily journal',
    content:
      '<h2>Today’s focus</h2><p></p><h2>What happened</h2><p></p><h2>Gratitude</h2><ul><li></li></ul><h2>Tomorrow</h2><p></p>',
  },
  {
    id: 'builtin-project',
    name: 'Project plan',
    title: 'Project plan',
    content:
      '<h2>Goal</h2><p></p><h2>Scope</h2><ul><li></li></ul><h2>Milestones</h2><ol><li></li></ol><h2>Risks</h2><p></p><h2>Next steps</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p></p></li></ul>',
  },
  {
    id: 'builtin-weekly',
    name: 'Weekly review',
    title: 'Weekly review',
    content:
      '<h2>Wins</h2><ul><li></li></ul><h2>Challenges</h2><ul><li></li></ul><h2>Lessons</h2><p></p><h2>Next week</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p></p></li></ul>',
  },
  {
    id: 'builtin-study',
    name: 'Study notes',
    title: 'Study notes',
    content:
      '<h2>Key ideas</h2><ul><li></li></ul><h2>Summary</h2><p></p><h2>Questions</h2><ul><li></li></ul><h2>Recall check</h2><p></p>',
  },
];

export default BUILTIN_TEMPLATES;
