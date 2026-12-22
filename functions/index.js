/**
 * Cloud Functions entry point. Firebase deploys what this file exports, so it
 * lists every function by name — the code lives in the modules:
 *   shared.js     helpers (guards, Telegram / email sending, audit) — no functions
 *   members.js    member lifecycle, admins, applications, the public directory
 *   telegram.js   the bot, notifications and the app's fire-and-forget callables
 *   scheduled.js  scheduled jobs (digest, reminders, check-ins, morning brief, …)
 *   deptGroups.js department Telegram groups (setup, posts, dashboard controls)
 *   requestsIo.js requests: ask someone for a meeting or a project
 *   calendarIo.js calendars: free/busy, the private subscribe link and its feed
 *   googleCalIo.js Google Calendar: connect, busy times, the Student Union calendar
 *   regionsIo.js  "Your department": regions, their community groups, moving members
 *   regionLoopIo.js  …its weekly reports, reminders, alerts, the month's best head of region
 *   santa.js      Secret Santa (temporary; see the file for how to remove it)
 * Adding a function: write it in its module, then name it here. Removing a name
 * here deletes the deployed function (CI refuses that without --force).
 */
const members = require("./members");
const telegram = require("./telegram");
const scheduled = require("./scheduled");
const deptGroups = require("./deptGroups");
const requestsIo = require("./requestsIo");
const calendarIo = require("./calendarIo");
const googleCalIo = require("./googleCalIo");
const santa = require("./santa");
const regionsIo = require("./regionsIo");
const regionLoopIo = require("./regionLoopIo");

// members.js
exports.syncDirectory = members.syncDirectory;
exports.memberChanged = members.memberChanged;
exports.approveMember = members.approveMember;
exports.rejectApplication = members.rejectApplication;
exports.promoteToAdmin = members.promoteToAdmin;
exports.removeAdmin = members.removeAdmin;
exports.adminRoster = members.adminRoster;
exports.changeMemberEmail = members.changeMemberEmail;
exports.archiveMember = members.archiveMember;
exports.deleteMember = members.deleteMember;
exports.restoreMember = members.restoreMember;

// telegram.js
exports.telegramLinkCode = telegram.telegramLinkCode;
exports.adminTelegramLinkCode = telegram.adminTelegramLinkCode;
exports.memberActivity = telegram.memberActivity;
exports.chatMessageSent = telegram.chatMessageSent;
exports.telegramSignIn = telegram.telegramSignIn;
exports.rsvpChanged = telegram.rsvpChanged;
exports.kudosSent = telegram.kudosSent;
exports.noticeSent = telegram.noticeSent;
exports.suggestionAnswered = telegram.suggestionAnswered;
exports.telegramWebhook = telegram.telegramWebhook;
exports.notifyNewRegistration = telegram.notifyNewRegistration;
exports.notifyTelegram = telegram.notifyTelegram;

// scheduled.js
exports.archiveCompletedProjects = scheduled.archiveCompletedProjects;
exports.finishPastEvents = scheduled.finishPastEvents;
exports.weeklyDigest = scheduled.weeklyDigest;
exports.sendReminders = scheduled.sendReminders;
exports.actionAssigned = scheduled.actionAssigned;
exports.meetingCheckIns = scheduled.meetingCheckIns;
exports.morningBrief = scheduled.morningBrief;
exports.pushNudges = scheduled.pushNudges;
exports.telegramGroupUpdate = deptGroups.telegramGroupUpdate;
exports.requestSent = requestsIo.requestSent;
exports.requestDecide = requestsIo.requestDecide;
exports.freeBusy = calendarIo.freeBusy;
exports.calendarLink = calendarIo.calendarLink;
exports.calendarFeed = calendarIo.calendarFeed;
exports.googleCalendarStart = googleCalIo.googleCalendarStart;
exports.googleCalendarFinish = googleCalIo.googleCalendarFinish;
exports.googleCalendarStatus = googleCalIo.googleCalendarStatus;
exports.googleCalendarDisconnect = googleCalIo.googleCalendarDisconnect;
exports.googleCalendarSync = googleCalIo.googleCalendarSync;
exports.googleCalendarPush = googleCalIo.googleCalendarPush;

// regionsIo.js — department tools: regions (Your department)
exports.regionGroupLink = regionsIo.regionGroupLink;
exports.regionGroupUnlink = regionsIo.regionGroupUnlink;
exports.regionCounts = regionsIo.regionCounts;
exports.setMemberDepartment = regionsIo.setMemberDepartment;
// regionLoopIo.js — weekly reports: the other side is told; "Remind everyone missing"
exports.regionReportChanged = regionLoopIo.regionReportChanged;
exports.regionReportRemind = regionLoopIo.regionReportRemind;
exports.regionReportRemindOne = regionLoopIo.regionReportRemindOne;

// santa.js — temporary (Secret Santa, /santa)
exports.santa = santa.santa;
exports.santaAdmin = santa.santaAdmin;
