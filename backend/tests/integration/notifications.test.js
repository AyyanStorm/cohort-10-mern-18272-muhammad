import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { db } from '../../src/config/db.js';
import { handleNotificationEmailJob } from '../../src/jobs/notificationEmailJob.js';
import { notificationRepository } from '../../src/repositories/notificationRepository.js';
import { runReminderSweep } from '../../src/services/reminderScheduler.js';
import mailer from '../../src/services/mailer.js';
import { computeNextOccurrence } from '../../src/utils/time.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function postReminder(token, body) {
  return request(app).post('/api/reminders').set(authHeader(token)).send(body);
}

function patchReminder(token, id, body) {
  return request(app).patch(`/api/reminders/${id}`).set(authHeader(token)).send(body);
}

function listReminders(token, query = '') {
  return request(app).get(`/api/reminders${query}`).set(authHeader(token));
}

function createTask(token, body) {
  return request(app)
    .post('/api/tasks')
    .set(authHeader(token))
    .send({ title: 'Task', ...body });
}

function listNotifications(token, query = '') {
  return request(app).get(`/api/notifications${query}`).set(authHeader(token));
}

function patchPreferences(token, body) {
  return request(app).patch('/api/notifications/preferences').set(authHeader(token)).send(body);
}

describe('notifications and reminders', function () {
  this.timeout(25000);

  let owner;
  let stranger;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
    stranger = await createUserAndToken(app);
  });

  it('returns safe defaults and updates channel, quiet-hours, timezone and summary preferences', async function () {
    const initial = await request(app)
      .get('/api/notifications/preferences')
      .set(authHeader(owner.token));

    expect(initial.status).to.equal(200);
    const defaults = initial.body.data.preferences;
    expect(defaults).to.include({
      inAppEnabled: true,
      browserEnabled: false,
      emailEnabled: false,
      pushEnabled: false,
      quietHoursEnabled: false,
      timezone: 'UTC',
      taskDueRemindersEnabled: false,
      dailySummaryEnabled: false,
      weeklySummaryEnabled: false,
      summaryTime: '08:00',
    });
    expect(defaults.capabilities.emailDeliveryAvailable).to.equal(false);
    expect(defaults.capabilities.pushAvailable).to.equal(false);

    const updated = await patchPreferences(owner.token, {
      inAppEnabled: true,
      browserEnabled: true,
      emailEnabled: true,
      pushEnabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '22:30',
      quietHoursEnd: '06:30',
      timezone: 'Asia/Karachi',
      taskDueRemindersEnabled: true,
      dailySummaryEnabled: true,
      weeklySummaryEnabled: true,
      summaryTime: '09:15',
    });

    expect(updated.status).to.equal(200);
    expect(updated.body.data.preferences).to.include({
      browserEnabled: true,
      emailEnabled: true,
      pushEnabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '22:30',
      quietHoursEnd: '06:30',
      timezone: 'Asia/Karachi',
      taskDueRemindersEnabled: true,
      dailySummaryEnabled: true,
      weeklySummaryEnabled: true,
      summaryTime: '09:15',
    });

    const invalidZone = await patchPreferences(owner.token, { timezone: 'Mars/Olympus' });
    expect(invalidZone.status).to.equal(400);
    expect(invalidZone.body.error.code).to.equal('VALIDATION_ERROR');

    const invalidTime = await patchPreferences(owner.token, { summaryTime: '25:99' });
    expect(invalidTime.status).to.equal(400);

    const empty = await patchPreferences(owner.token, {});
    expect(empty.status).to.equal(400);

    const otherUser = await request(app)
      .get('/api/notifications/preferences')
      .set(authHeader(stranger.token));
    expect(otherUser.body.data.preferences.timezone).to.equal('UTC');
    expect(otherUser.body.data.preferences.browserEnabled).to.equal(false);
  });

  it('creates, lists, updates and deletes reminders while enforcing ownership', async function () {
    const taskResponse = await createTask(owner.token, { title: 'Reminder task' });
    const task = taskResponse.body.data.task;
    const future = new Date(Date.now() + 3 * 3600_000).toISOString();
    // Use a date comfortably ahead of the reminder in any local timezone
    // (Karachi can already be on the next calendar day while UTC is not).
    const futureDate = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);

    const created = await postReminder(owner.token, {
      title: 'Review the plan',
      message: 'Bring the notes',
      task_id: task.id,
      remind_at: future,
      timezone: 'Asia/Karachi',
      repeat_rule: 'weekly',
      repeat_until: futureDate,
      channels: ['in_app', 'browser'],
    });

    expect(created.status).to.equal(201);
    const reminder = created.body.data.reminder;
    expect(reminder).to.include({
      title: 'Review the plan',
      message: 'Bring the notes',
      taskId: task.id,
      timezone: 'Asia/Karachi',
      repeatRule: 'weekly',
      repeatUntil: futureDate,
      active: true,
    });
    expect(reminder.channels).to.deep.equal(['in_app', 'browser']);
    expect(reminder.task).to.include({ id: task.id, title: 'Reminder task' });

    const activeList = await listReminders(owner.token);
    expect(activeList.status).to.equal(200);
    expect(activeList.body.data.reminders.map((item) => item.id)).to.deep.equal([reminder.id]);

    expect((await listReminders(stranger.token)).body.data.reminders).to.have.length(0);
    expect(
      (await request(app).get(`/api/reminders/${reminder.id}`).set(authHeader(stranger.token)))
        .status,
    ).to.equal(404);
    expect((await patchReminder(stranger.token, reminder.id, { title: 'Mine now' })).status).to.equal(404);
    expect(
      (await request(app).delete(`/api/reminders/${reminder.id}`).set(authHeader(stranger.token)))
        .status,
    ).to.equal(404);
    expect(
      (
        await postReminder(stranger.token, {
          title: 'Steal task',
          task_id: task.id,
          remind_at: future,
        })
      ).status,
    ).to.equal(404);

    const paused = await patchReminder(owner.token, reminder.id, {
      title: 'Review the final plan',
      repeat_rule: 'none',
      is_active: false,
    });
    expect(paused.status).to.equal(200);
    expect(paused.body.data.reminder).to.include({
      title: 'Review the final plan',
      repeatRule: 'none',
      repeatUntil: null,
      active: false,
    });
    expect((await listReminders(owner.token)).body.data.reminders).to.have.length(0);
    const inactive = await listReminders(owner.token, '?status=inactive');
    expect(inactive.body.data.reminders).to.have.length(1);
    expect((await listReminders(owner.token, '?status=all')).body.data.reminders).to.have.length(1);

    const deleted = await request(app)
      .delete(`/api/reminders/${reminder.id}`)
      .set(authHeader(owner.token));
    expect(deleted.status).to.equal(204);
    expect(
      (await request(app).get(`/api/reminders/${reminder.id}`).set(authHeader(owner.token))).status,
    ).to.equal(404);
  });

  it('validates reminder payloads', async function () {
    const future = new Date(Date.now() + 3600_000).toISOString();
    expect((await postReminder(owner.token, { remind_at: future })).status).to.equal(400);
    expect(
      (
        await postReminder(owner.token, {
          title: 'Bad channel',
          remind_at: future,
          channels: ['sms'],
        })
      ).status,
    ).to.equal(400);
    expect(
      (
        await postReminder(owner.token, {
          title: 'Bad zone',
          remind_at: future,
          timezone: 'Not/AZone',
        })
      ).status,
    ).to.equal(400);
    expect(
      (
        await postReminder(owner.token, {
          title: 'Bad range',
          remind_at: '2026-06-10T10:00:00.000Z',
          timezone: 'UTC',
          repeat_rule: 'daily',
          repeat_until: '2026-06-01',
        })
      ).status,
    ).to.equal(400);

    const missing = await request(app)
      .patch('/api/reminders/999999')
      .set(authHeader(owner.token))
      .send({ title: 'Nope' });
    expect(missing.status).to.equal(404);
  });

  it('fires due reminders into the notification center with read state isolated per user', async function () {
    const due = new Date(Date.now() - 60_000).toISOString();
    const created = await postReminder(owner.token, {
      title: 'Due reminder',
      message: 'Check the backlog',
      remind_at: due,
      channels: ['in_app'],
    });
    expect(created.status).to.equal(201);

    const now = new Date();
    const sweep = await runReminderSweep({ now });
    expect(sweep.remindersProcessed).to.equal(1);
    expect(sweep.notificationsCreated).to.equal(1);

    const inbox = await listNotifications(owner.token);
    expect(inbox.status).to.equal(200);
    expect(inbox.body.data.unreadCount).to.equal(1);
    expect(inbox.body.data.total).to.equal(1);
    const notification = inbox.body.data.notifications[0];
    expect(notification).to.include({
      type: 'reminder',
      title: 'Due reminder',
      body: 'Check the backlog',
      read: false,
    });
    expect(notification.deliveries).to.deep.include({
      channel: 'in_app',
      status: 'delivered',
      detail: null,
    });

    const reminderAfter = await request(app)
      .get(`/api/reminders/${created.body.data.reminder.id}`)
      .set(authHeader(owner.token));
    expect(reminderAfter.body.data.reminder.active).to.equal(false);
    expect(reminderAfter.body.data.reminder.lastFiredAt).to.be.a('string');

    expect((await listNotifications(stranger.token)).body.data.notifications).to.have.length(0);
    expect(
      (
        await request(app)
          .post(`/api/notifications/${notification.id}/read`)
          .set(authHeader(stranger.token))
      ).status,
    ).to.equal(404);

    const unread = await listNotifications(owner.token, '?filter=unread');
    expect(unread.body.data.notifications).to.have.length(1);
    const readAll = await request(app)
      .post('/api/notifications/read-all')
      .set(authHeader(owner.token));
    expect(readAll.status).to.equal(200);
    expect(readAll.body.data.unreadCount).to.equal(0);
    expect((await listNotifications(owner.token, '?filter=unread')).body.data.notifications).to.have.length(0);
    expect((await listNotifications(owner.token, '?filter=read')).body.data.notifications).to.have.length(1);

    const again = await runReminderSweep({ now: new Date(now.getTime() + 60_000) });
    expect(again.remindersProcessed).to.equal(0);
    expect(again.notificationsCreated).to.equal(0);

    const second = await postReminder(owner.token, {
      title: 'Second reminder',
      remind_at: new Date(Date.now() - 1000).toISOString(),
      channels: ['in_app'],
    });
    expect(second.status).to.equal(201);
    const secondSweep = await runReminderSweep({ now: new Date(Date.now() + 2000) });
    expect(secondSweep.notificationsCreated).to.equal(1);
    const singleRead = await request(app)
      .post(`/api/notifications/${secondSweep.notifications[0].id}/read`)
      .set(authHeader(owner.token));
    expect(singleRead.status).to.equal(200);
    expect(singleRead.body.data.notification.read).to.equal(true);
    expect(singleRead.body.data.unreadCount).to.equal(0);
  });

  it('advances repeating reminders in the user timezone, handles DST and stops at repeat_until', async function () {
    // 12:00 EST (UTC-5) on 2026-03-07; the next day the US is on EDT (UTC-4).
    const created = await postReminder(owner.token, {
      title: 'Daily standup',
      remind_at: '2026-03-07T17:00:00.000Z',
      timezone: 'America/New_York',
      repeat_rule: 'daily',
      repeat_until: '2026-03-08',
      channels: ['in_app'],
    });
    expect(created.status).to.equal(201);
    const reminderId = created.body.data.reminder.id;

    const first = await runReminderSweep({ now: new Date('2026-03-07T18:00:00.000Z') });
    expect(first.notificationsCreated).to.equal(1);
    const afterFirst = await request(app)
      .get(`/api/reminders/${reminderId}`)
      .set(authHeader(owner.token));
    expect(afterFirst.body.data.reminder.active).to.equal(true);
    expect(afterFirst.body.data.reminder.remindAt).to.equal('2026-03-08T16:00:00.000Z');

    const second = await runReminderSweep({ now: new Date('2026-03-08T17:00:00.000Z') });
    expect(second.notificationsCreated).to.equal(1);
    const afterSecond = await request(app)
      .get(`/api/reminders/${reminderId}`)
      .set(authHeader(owner.token));
    expect(afterSecond.body.data.reminder.active).to.equal(false);
    expect(afterSecond.body.data.reminder.lastFiredAt).to.equal('2026-03-08T17:00:00.000Z');

    // Month-end clamps to the last day of the shorter month.
    const monthly = computeNextOccurrence(
      new Date('2026-01-31T10:00:00.000Z'),
      'UTC',
      'monthly',
      null,
    );
    expect(monthly.toISOString()).to.equal('2026-02-28T10:00:00.000Z');
  });

  it('snoozes a notification by rescheduling its reminder and fires it again later', async function () {
    const created = await postReminder(owner.token, {
      title: 'Snooze me',
      remind_at: new Date(Date.now() - 60_000).toISOString(),
      channels: ['in_app'],
    });
    expect(created.status).to.equal(201);

    const firstSweep = await runReminderSweep({ now: new Date() });
    expect(firstSweep.notificationsCreated).to.equal(1);
    const notification = firstSweep.notifications[0];

    const invalid = await request(app)
      .post(`/api/notifications/${notification.id}/snooze`)
      .set(authHeader(owner.token))
      .send({ minutes: 0 });
    expect(invalid.status).to.equal(400);
    const invalidPast = await request(app)
      .post(`/api/notifications/${notification.id}/snooze`)
      .set(authHeader(owner.token))
      .send({ snoozedUntil: new Date(Date.now() - 60_000).toISOString() });
    expect(invalidPast.status).to.equal(400);

    const snoozed = await request(app)
      .post(`/api/notifications/${notification.id}/snooze`)
      .set(authHeader(owner.token))
      .send({ minutes: 30 });
    expect(snoozed.status).to.equal(200);
    expect(snoozed.body.data.notification.read).to.equal(true);
    expect(snoozed.body.data.notification.snoozedUntil).to.be.a('string');
    expect(snoozed.body.data.reminder.active).to.equal(true);
    expect(snoozed.body.data.reminder.remindAt).to.equal(
      snoozed.body.data.notification.snoozedUntil,
    );

    const dueAgain = new Date(new Date(snoozed.body.data.notification.snoozedUntil).getTime() + 1000);
    const secondSweep = await runReminderSweep({ now: dueAgain });
    expect(secondSweep.notificationsCreated).to.equal(1);
    const inbox = await listNotifications(owner.token);
    expect(inbox.body.data.notifications).to.have.length(2);
    expect(inbox.body.data.unreadCount).to.equal(1);
    expect(inbox.body.data.notifications[0].read).to.equal(false);
    expect(inbox.body.data.notifications[1].read).to.equal(true);
  });

  it('respects channel preferences, quiet hours and the verified-domain gate for email', async function () {
    await patchPreferences(owner.token, {
      browserEnabled: true,
      emailEnabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '22:30',
      quietHoursEnd: '23:30',
      timezone: 'UTC',
    });

    const quietReminder = await postReminder(owner.token, {
      title: 'Quiet hours reminder',
      remind_at: '2026-06-01T22:00:00.000Z',
      timezone: 'UTC',
      channels: ['in_app', 'browser', 'email'],
    });
    expect(quietReminder.status).to.equal(201);
    const quietSweep = await runReminderSweep({ now: new Date('2026-06-01T23:00:00.000Z') });
    expect(quietSweep.notificationsCreated).to.equal(1);
    const quietNotification = quietSweep.notifications[0];
    const quietDeliveries = Object.fromEntries(
      quietNotification.deliveries.map((delivery) => [delivery.channel, delivery.status]),
    );
    expect(quietDeliveries).to.deep.equal({
      in_app: 'delivered',
      browser: 'quiet_hours',
      email: 'quiet_hours',
    });
    expect(await db('jobs').count({ count: '*' }).first()).to.include({ count: 0 });

    await patchPreferences(owner.token, { quietHoursEnabled: false, browserEnabled: false });
    const blockedReminder = await postReminder(owner.token, {
      title: 'Blocked email reminder',
      remind_at: '2026-06-02T10:00:00.000Z',
      timezone: 'UTC',
      channels: ['in_app', 'browser', 'email'],
    });
    expect(blockedReminder.status).to.equal(201);
    const blockedSweep = await runReminderSweep({ now: new Date('2026-06-02T11:00:00.000Z') });
    expect(blockedSweep.notificationsCreated).to.equal(1);
    const blocked = blockedSweep.notifications[0];
    const blockedDeliveries = Object.fromEntries(
      blocked.deliveries.map((delivery) => [delivery.channel, delivery.status]),
    );
    expect(blockedDeliveries).to.deep.equal({
      in_app: 'delivered',
      email: 'blocked_unverified',
    });
    expect(await db('jobs').count({ count: '*' }).first()).to.include({ count: 0 });

    await patchPreferences(owner.token, {
      inAppEnabled: false,
      browserEnabled: false,
      emailEnabled: false,
    });
    const optOutReminder = await postReminder(owner.token, {
      title: 'Opted out reminder',
      remind_at: '2026-06-03T10:00:00.000Z',
      timezone: 'UTC',
      channels: ['in_app', 'browser', 'email'],
    });
    expect(optOutReminder.status).to.equal(201);
    const optOutSweep = await runReminderSweep({ now: new Date('2026-06-03T11:00:00.000Z') });
    expect(optOutSweep.notificationsCreated).to.equal(0);
    const afterOptOut = await request(app)
      .get(`/api/reminders/${optOutReminder.body.data.reminder.id}`)
      .set(authHeader(owner.token));
    expect(afterOptOut.body.data.reminder.active).to.equal(false);
  });

  it('activates the queued email job only when the verified-domain flag is on', async function () {
    await patchPreferences(owner.token, { emailEnabled: true });

    const reminder = await postReminder(owner.token, {
      title: 'Email when verified',
      remind_at: '2026-07-01T10:00:00.000Z',
      timezone: 'UTC',
      channels: ['email'],
    });
    expect(reminder.status).to.equal(201);
    const sweep = await runReminderSweep({ now: new Date('2026-07-01T11:00:00.000Z') });
    expect(sweep.notificationsCreated).to.equal(1);
    const notificationId = sweep.notifications[0].id;
    expect(sweep.notifications[0].deliveries[0]).to.include({
      channel: 'email',
      status: 'blocked_unverified',
    });

    const blockedResult = await handleNotificationEmailJob({ notificationId });
    expect(blockedResult.status).to.equal('blocked_unverified');

    const previousEnabled = env.notifications.emailEnabled;
    const previousSend = mailer.sendReminderEmail;
    env.notifications.emailEnabled = true;
    let sentPayload = null;
    mailer.sendReminderEmail = async (payload) => {
      sentPayload = payload;
      return { delivered: true };
    };
    try {
      await notificationRepository.recordDelivery(notificationId, 'email', 'queued', null);
      const result = await handleNotificationEmailJob({ notificationId });
      expect(result.status).to.equal('sent');
      expect(sentPayload.to).to.equal(owner.credentials.email);
      expect(sentPayload.title).to.equal('Email when verified');
      const delivery = await db('notification_deliveries')
        .where({ notification_id: notificationId, channel: 'email' })
        .first();
      expect(delivery.status).to.equal('sent');
    } finally {
      env.notifications.emailEnabled = previousEnabled;
      mailer.sendReminderEmail = previousSend;
    }
  });

  it('creates deduped due, upcoming and overdue task notifications when opted in', async function () {
    const secret = 'private-note-content-must-not-leak';
    const dueToday = await createTask(owner.token, {
      title: 'Due today task',
      description: `Body ${secret}`,
      due_date: '2026-12-19',
    });
    const upcoming = await createTask(owner.token, {
      title: 'Tomorrow task',
      due_date: '2026-12-20',
    });
    const overdue = await createTask(owner.token, {
      title: 'Overdue task',
      due_date: '2026-12-17',
    });
    expect(dueToday.status).to.equal(201);
    expect(upcoming.status).to.equal(201);
    expect(overdue.status).to.equal(201);

    const now = new Date('2026-12-19T10:00:00.000Z');
    const disabledSweep = await runReminderSweep({ now });
    expect(disabledSweep.notificationsCreated).to.equal(0);

    await patchPreferences(owner.token, {
      taskDueRemindersEnabled: true,
      timezone: 'UTC',
    });
    const sweep = await runReminderSweep({ now });
    expect(sweep.notificationsCreated).to.equal(3);
    const inbox = await listNotifications(owner.token);
    const types = inbox.body.data.notifications.map((item) => item.type).sort();
    expect(types).to.deep.equal(['task_due', 'task_overdue', 'task_upcoming']);
    expect(JSON.stringify(inbox.body.data.notifications)).to.not.include(secret);
    expect(
      inbox.body.data.notifications.find((item) => item.type === 'task_due').title,
    ).to.equal('Task due today: Due today task');

    const repeat = await runReminderSweep({ now: new Date('2026-12-19T11:00:00.000Z') });
    expect(repeat.notificationsCreated).to.equal(0);

    // Completing a linked task cancels its pending reminder instead of notifying.
    const linked = await createTask(owner.token, { title: 'Reminder on completing task' });
    const reminder = await postReminder(owner.token, {
      title: 'Should not fire',
      task_id: linked.body.data.task.id,
      remind_at: '2026-12-19T09:00:00.000Z',
      channels: ['in_app'],
    });
    expect(reminder.status).to.equal(201);
    await request(app)
      .patch(`/api/tasks/${linked.body.data.task.id}`)
      .set(authHeader(owner.token))
      .send({ status: 'completed' });
    const afterComplete = await runReminderSweep({ now: new Date('2026-12-19T12:00:00.000Z') });
    expect(afterComplete.notificationsCreated).to.equal(0);
    expect(
      (
        await request(app)
          .get(`/api/reminders/${reminder.body.data.reminder.id}`)
          .set(authHeader(owner.token))
      ).body.data.reminder.active,
    ).to.equal(false);
  });

  it('generates daily and weekly summaries once per local period after the summary time', async function () {
    await createTask(owner.token, { title: 'Summary task', due_date: '2026-12-19' });
    await patchPreferences(owner.token, {
      dailySummaryEnabled: true,
      weeklySummaryEnabled: true,
      timezone: 'Asia/Karachi',
      summaryTime: '08:00',
    });

    // 04:00 UTC is 09:00 in Karachi, after the 08:00 summary time.
    const morning = new Date('2026-12-19T04:00:00.000Z');
    const first = await runReminderSweep({ now: morning });
    expect(first.notificationsCreated).to.equal(2);
    const inbox = await listNotifications(owner.token);
    const summaries = inbox.body.data.notifications.filter((item) =>
      ['daily_summary', 'weekly_summary'].includes(item.type),
    );
    expect(summaries).to.have.length(2);
    expect(summaries.find((item) => item.type === 'daily_summary').body).to.include(
      '1 due today',
    );

    const samePeriod = await runReminderSweep({ now: new Date('2026-12-19T05:00:00.000Z') });
    expect(samePeriod.notificationsCreated).to.equal(0);

    const nextDay = await runReminderSweep({ now: new Date('2026-12-20T04:00:00.000Z') });
    expect(nextDay.notificationsCreated).to.equal(1);
    expect(nextDay.notifications[0].type).to.equal('daily_summary');

    const beforeSummaryTime = await runReminderSweep({ now: new Date('2026-12-21T01:00:00.000Z') });
    expect(beforeSummaryTime.notificationsCreated).to.equal(0);
  });
});
