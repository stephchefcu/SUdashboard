// The bot's words in English, Uzbek (Latin) and Russian. A member picks one in
// /settings or on their profile (members.lang; missing = English). Pure.
//
// t(lang, key, vars): `{name}` placeholders are filled from vars — callers pass
// values that are ALREADY HTML-escaped. A key missing in uz/ru falls back to
// English, so a half-translated string never breaks a message.
//
// Uzbek and Russian were written by Claude and should be read by a native
// speaker; fix a string here and every message using it changes.

const LANGS = ["en", "uz", "ru"];
const LANG_NAME = { en: "English", uz: "O‘zbekcha", ru: "Русский" };
const langOf = (member) => (member && LANGS.includes(member.lang) ? member.lang : "en");

const S = {
  en: {
    "btn.open": "📱 Open",
    "btn.going": "✅ I'm going",
    "btn.goingCount": "✅ I'm going · {n} going",
    "btn.goingTitle": "✅ Going: {title}",
    "btn.join": "🙋 Join: {title}",
    "btn.done": "✔️ Done",
    "btn.here": "✅ I'm here",
    "btn.snooze": "⏰ Remind me tomorrow",
    "btn.cantCome": "🙅 Can't come",
    "btn.approve": "✅ Approve",
    "btn.deny": "❌ Deny",
    "btn.stopMorning": "🔕 Stop morning messages",
    "btn.map": "🗺 Map",

    waiting: "⏳ Waiting for approval",
    due: "⏳ Due {date}",
    changedHead: "✏️ <b>What changed</b>",
    removed: "removed",
    "f.title": "Name", "f.status": "Status", "f.priority": "Priority", "f.dueDate": "Due date",
    "f.date": "Date", "f.time": "Time", "f.startTime": "Starts", "f.endTime": "Ends",
    "f.location": "Place", "f.city": "City", "f.branch": "Branch", "f.people": "People",
    "st.todo": "To do", "st.in-progress": "In progress", "st.review": "Review", "st.done": "Done",
    "st.proposed": "Proposed", "st.upcoming": "Upcoming", "st.ongoing": "On now", "st.completed": "Completed",
    "st.cancelled": "Cancelled", "st.denied": "Not approved", "st.published": "Published", "st.archived": "Archived",
    "pr.low": "Low", "pr.medium": "Medium", "pr.high": "High", "pr.urgent": "Urgent",

    "why.approver": "You're asked to approve this",
    "why.proposer": "You proposed this",
    "why.lead": "You lead this project",
    "why.onProject": "You're on this project",
    "why.organiser": "You're the organiser",
    "why.going": "You said you're going",
    "why.team": "You're on the team",
    "why.invited": "You're invited",
    "why.admin": "You're an admin",
    "why.all": "Sent to all members · /settings to change",
    "notice.from": "A notice from the Student Union",
    "idea.head": "💡 <b>Your idea: “{title}”</b>",
    "idea.st.new": "📬 Received — thank you.",
    "idea.st.reviewing": "👀 We’re looking at it.",
    "idea.st.planned": "🗓 It’s planned.",
    "idea.st.done": "✅ It’s done — thank you!",
    "idea.st.not-now": "⏸ Not now.",
    "idea.ledTo": "➡️ It led to: <b>{title}</b>",
    "idea.thanks": "🙏 You got a thank-you on your profile.",
    "why.chat": "You're in this chat",
    "why.attended": "You were invited to this meeting",

    remind: "📝 <b>Reminder:</b> {title}",
    "b.self": "🎂 Happy birthday, {name}! 🎉\nEveryone at the Student Union wishes you a great day.",
    "b.other": "🎂 Today is <b>{name}</b>'s birthday! Wish them a happy one 🎉",
    taskDue: "📝 <b>Task due tomorrow:</b> {title}",
    project: "📁 {title}",
    tapDone: "Finished it? Tap Done below 👇",
    actionDue: "📝 <b>Due tomorrow:</b> {text}",
    fromMeeting: "🗓 From the meeting: {title}",
    newAction: "📝 <b>New action item for you:</b> {text}",
    addedBy: "✍️ Added by {name}",
    meetingTomorrow: "⏰ <b>Meeting tomorrow:</b> {title}",
    cantComeHint: "Can't make it? Tap below to tell the organiser.",
    eventSoon: "⏰ <b>Today at {time}:</b> {title}",
    map: "🗺 Map: {url}",
    checkIn: "🕒 <b>Starting at {time}:</b> {title}",
    checkInTap: "Tap when you're there, so the organiser knows who came 👇",
    comingTap: "Coming? Tap the button below so the organisers know 👇",
    minutes: "📝 <b>Minutes:</b> {title} ({date})",
    yourActions: "<b>Your action items</b>",
    otherActions: "Other action items for the team: {n}",
    cancelled: "❌ <b>Cancelled:</b> {title}",
    cantComeNote: "🙅 <b>{name}</b> can't come to <b>{title}</b> ({when})",

    "c.mention": "💬 <b>{who}</b> mentioned you in <b>{where}</b>",
    "c.msg": "💬 <b>{who}</b> in <b>{where}</b>",
    "c.photo": "📷 Photo",
    "c.poll": "📊 Poll: {q} — vote in the chat",
    "c.reply": "<i>↩️ Reply to this message to answer in the chat.</i>",
    "k.thanked": "🙏 <b>{who}</b> thanked you",
    "k.thankedFor": "🙏 <b>{who}</b> thanked you for <b>{what}</b>",

    "m.hello": "☀️ <b>Good morning, {name}!</b> Here's your day:",
    "m.due": "📝 <b>Due</b>",
    "m.overdue": "overdue",
    "m.today": "today",
    "m.from": "from {title}",
    "m.meetings": "🕒 <b>Meetings</b>",
    "m.events": "🎟 <b>Events</b>",
    "m.nothing": "☀️ Nothing due today and nothing on your calendar. Enjoy the day 🎉",

    "o.head": "🌙 <b>While you were away</b>",
    "o.more": "…and {n} more",

    "s.text": "🔔 <b>What should I send you?</b>\nTap a line to switch it on or off. Approvals and things assigned to you always come.",
    "s.on": "on", "s.off": "off",
    "s.events": "New events", "s.announcements": "Announcements", "s.chats": "Chat messages",
    "s.reminders": "Reminders and meeting notes", "s.digest": "Weekly digest and monthly highlights",
    "s.social": "Thanks and birthdays", "s.morning": "Morning message at 8:00",
    "s.lang": "🌐 Language: {name}",

    "set.approved": "✅ Approved · Open", "set.approvedBy": "✅ Approved by {name} · Open",
    "set.declined": "❌ Declined · Open", "set.declinedBy": "❌ Declined by {name} · Open",
    "set.checkedIn": "✅ You're checked in · Open",
    "rep.snoozed": "⏰ OK, I'll remind you tomorrow.",
    "rep.toldOrganiser": "OK, I told the organiser.",
    "rep.alreadyTold": "The organiser already knows.",
    "rep.notInvited": "You're not on this meeting's list.",
    "rep.gone": "That's no longer open.",
    "rep.on": "🔔 On", "rep.off": "🔕 Off",
    "g.done": "✅ Set up for the <b>{dept}</b> department by {name}. I'll post here: {list}.",
    "g.today": "☀️ <b>Today in {dept}</b>",
    "g.week": "🗓 <b>This week in {dept}</b>",
    "g.tasks": "📝 <b>Open tasks in {dept}</b>",
    "g.dueSec": "📝 <b>Tasks due</b>",
    "g.nothingToday": "Nothing due or on today in {dept}. 🎉",
    "g.nothingWeek": "Nothing planned this week in {dept} yet.",
    "g.noTasks": "No open tasks in {dept}. 🎉",
    "g.birthday": "🎂 It's <b>{name}</b>'s birthday today — happy birthday!",
    "g.kudos": "🙏 <b>{from}</b> thanked <b>{to}</b>",
    "g.stop": "🔕 OK — I'll stop posting here.",
    "g.notSetUp": "I'm not set up for a department here yet. A department head can send /setup.",
    "gp.events": "new events", "gp.projects": "new projects", "gp.meetings": "department meetings",
    "gp.announcements": "announcements", "gp.morning": "a morning summary", "gp.digest": "a weekly digest",
    "gp.celebrations": "birthdays and thanks",
    "rq.meeting": "🙋 <b>{name}</b> asks you for a meeting: <b>{title}</b>",
    "rq.project": "🙋 <b>{name}</b> asks you to take on a project: <b>{title}</b>",
    "rq.pick": "Pick a time that suits you, or decline:",
    "rq.due": "Wanted by {date}",
    "rq.accept": "✅ Accept", "rq.decline": "❌ Decline",
    "rq.accepted": "✅ <b>{name}</b> accepted your request: <b>{title}</b>",
    "rq.needsOk": "It now waits for their manager's approval.",
    "rq.declined": "❌ <b>{name}</b> declined your request: <b>{title}</b>",
    "rq.doneYes": "✅ Accepted · Open", "rq.doneNo": "❌ Declined · Open",
  },

  uz: {
    "btn.open": "📱 Ochish",
    "btn.going": "✅ Boraman",
    "btn.goingCount": "✅ Boraman · {n} kishi boradi",
    "btn.goingTitle": "✅ Boraman: {title}",
    "btn.join": "🙋 Qo‘shilish: {title}",
    "btn.done": "✔️ Bajarildi",
    "btn.here": "✅ Shu yerdaman",
    "btn.snooze": "⏰ Ertaga eslat",
    "btn.cantCome": "🙅 Kela olmayman",
    "btn.approve": "✅ Tasdiqlash",
    "btn.deny": "❌ Rad etish",
    "btn.stopMorning": "🔕 Ertalabki xabarlarni o‘chirish",
    "btn.map": "🗺 Xarita",

    waiting: "⏳ Tasdiqlash kutilmoqda",
    due: "⏳ Muddat: {date}",
    changedHead: "✏️ <b>Nima o‘zgardi</b>",
    removed: "olib tashlandi",
    "f.title": "Nomi", "f.status": "Holati", "f.priority": "Muhimligi", "f.dueDate": "Muddat",
    "f.date": "Sana", "f.time": "Vaqt", "f.startTime": "Boshlanishi", "f.endTime": "Tugashi",
    "f.location": "Joy", "f.city": "Shahar", "f.branch": "Filial", "f.people": "Ishtirokchilar",
    "st.todo": "Bajarilishi kerak", "st.in-progress": "Jarayonda", "st.review": "Tekshiruvda", "st.done": "Bajarildi",
    "st.proposed": "Taklif qilingan", "st.upcoming": "Rejalashtirilgan", "st.ongoing": "Hozir bo‘lmoqda", "st.completed": "Yakunlangan",
    "st.cancelled": "Bekor qilingan", "st.denied": "Tasdiqlanmagan", "st.published": "E’lon qilingan", "st.archived": "Arxivda",
    "pr.low": "Past", "pr.medium": "O‘rta", "pr.high": "Yuqori", "pr.urgent": "Shoshilinch",

    "why.approver": "Sizdan buni tasdiqlash so‘ralmoqda",
    "why.proposer": "Buni siz taklif qilgansiz",
    "why.lead": "Bu loyihani siz boshqarasiz",
    "why.onProject": "Siz shu loyiha jamoasidasiz",
    "why.organiser": "Siz tashkilotchisiz",
    "why.going": "Siz borishingizni belgilagansiz",
    "why.team": "Siz jamoadasiz",
    "why.invited": "Siz taklif qilingansiz",
    "why.admin": "Siz adminsiz",
    "why.all": "Barcha a’zolarga yuborildi · sozlash: /settings",
    "notice.from": "Talabalar ittifoqidan e’lon",
    "idea.head": "💡 <b>Sizning g‘oyangiz: “{title}”</b>",
    "idea.st.new": "📬 Qabul qilindi — rahmat.",
    "idea.st.reviewing": "👀 Ko‘rib chiqyapmiz.",
    "idea.st.planned": "🗓 Rejaga kiritildi.",
    "idea.st.done": "✅ Amalga oshirildi — rahmat!",
    "idea.st.not-now": "⏸ Hozircha emas.",
    "idea.ledTo": "➡️ Natijasi: <b>{title}</b>",
    "idea.thanks": "🙏 Profilingizda sizga rahmat bildirildi.",
    "why.chat": "Siz shu chatdasiz",
    "why.attended": "Siz shu uchrashuvga taklif qilingansiz",

    remind: "📝 <b>Eslatma:</b> {title}",
    "b.self": "🎂 Tug‘ilgan kuningiz bilan, {name}! 🎉\nTalabalar ittifoqi sizga ajoyib kun tilaydi.",
    "b.other": "🎂 Bugun <b>{name}</b>ning tug‘ilgan kuni! Tabriklashni unutmang 🎉",
    taskDue: "📝 <b>Ertaga muddati tugaydigan vazifa:</b> {title}",
    project: "📁 {title}",
    tapDone: "Bajardingizmi? Pastdagi «Bajarildi» tugmasini bosing 👇",
    actionDue: "📝 <b>Muddati ertaga:</b> {text}",
    fromMeeting: "🗓 Uchrashuvdan: {title}",
    newAction: "📝 <b>Siz uchun yangi vazifa:</b> {text}",
    addedBy: "✍️ Qo‘shgan: {name}",
    meetingTomorrow: "⏰ <b>Ertaga uchrashuv:</b> {title}",
    cantComeHint: "Kela olmaysizmi? Tashkilotchiga xabar berish uchun pastdagi tugmani bosing.",
    eventSoon: "⏰ <b>Bugun soat {time} da:</b> {title}",
    map: "🗺 Xarita: {url}",
    checkIn: "🕒 <b>Soat {time} da boshlanadi:</b> {title}",
    checkInTap: "Yetib kelganingizda bosing — tashkilotchi kim kelganini bilsin 👇",
    comingTap: "Borasizmi? Tashkilotchilar bilishi uchun pastdagi tugmani bosing 👇",
    minutes: "📝 <b>Uchrashuv natijalari:</b> {title} ({date})",
    yourActions: "<b>Sizning vazifalaringiz</b>",
    otherActions: "Jamoaning boshqa vazifalari: {n}",
    cancelled: "❌ <b>Bekor qilindi:</b> {title}",
    cantComeNote: "🙅 <b>{name}</b> «<b>{title}</b>»ga kela olmaydi ({when})",

    "c.mention": "💬 <b>{who}</b> sizni «<b>{where}</b>» chatida eslatdi",
    "c.msg": "💬 <b>{who}</b> · «<b>{where}</b>» chati",
    "c.photo": "📷 Rasm",
    "c.poll": "📊 So‘rovnoma: {q} — chatda ovoz bering",
    "c.reply": "<i>↩️ Chatda javob berish uchun shu xabarga javob yozing.</i>",
    "k.thanked": "🙏 <b>{who}</b> sizga rahmat aytdi",
    "k.thankedFor": "🙏 <b>{who}</b> sizga «<b>{what}</b>» uchun rahmat aytdi",

    "m.hello": "☀️ <b>Xayrli tong, {name}!</b> Bugungi kuningiz:",
    "m.due": "📝 <b>Muddatlar</b>",
    "m.overdue": "muddati o‘tgan",
    "m.today": "bugun",
    "m.from": "«{title}» uchrashuvidan",
    "m.meetings": "🕒 <b>Uchrashuvlar</b>",
    "m.events": "🎟 <b>Tadbirlar</b>",
    "m.nothing": "☀️ Bugun muddati tugaydigan ish ham, rejadagi uchrashuv ham yo‘q. Kuningiz yaxshi o‘tsin 🎉",

    "o.head": "🌙 <b>Siz yo‘qligingizda</b>",
    "o.more": "…va yana {n} ta",

    "s.text": "🔔 <b>Sizga nimalarni yuboray?</b>\nYoqish yoki o‘chirish uchun qatorni bosing. Tasdiqlash so‘rovlari va sizga berilgan ishlar har doim keladi.",
    "s.on": "yoqilgan", "s.off": "o‘chirilgan",
    "s.events": "Yangi tadbirlar", "s.announcements": "E’lonlar", "s.chats": "Chat xabarlari",
    "s.reminders": "Eslatmalar va uchrashuv natijalari", "s.digest": "Haftalik va oylik xulosalar",
    "s.social": "Rahmatlar va tug‘ilgan kunlar", "s.morning": "Soat 8:00 dagi ertalabki xabar",
    "s.lang": "🌐 Til: {name}",

    "set.approved": "✅ Tasdiqlandi · Ochish", "set.approvedBy": "✅ {name} tasdiqladi · Ochish",
    "set.declined": "❌ Rad etildi · Ochish", "set.declinedBy": "❌ {name} rad etdi · Ochish",
    "set.checkedIn": "✅ Belgilandingiz · Ochish",
    "rep.snoozed": "⏰ Yaxshi, ertaga eslataman.",
    "rep.toldOrganiser": "Yaxshi, tashkilotchiga xabar berdim.",
    "rep.alreadyTold": "Tashkilotchi allaqachon biladi.",
    "rep.notInvited": "Siz bu uchrashuv ro‘yxatida yo‘qsiz.",
    "rep.gone": "Bu endi ochiq emas.",
    "rep.on": "🔔 Yoqildi", "rep.off": "🔕 O‘chirildi",
    "g.done": "✅ {name} bu guruhni <b>{dept}</b> bo‘limi uchun sozladi. Bu yerga yuboraman: {list}.",
    "g.today": "☀️ <b>{dept}: bugun</b>",
    "g.week": "🗓 <b>{dept}: shu hafta</b>",
    "g.tasks": "📝 <b>{dept}: ochiq vazifalar</b>",
    "g.dueSec": "📝 <b>Vazifalar muddati</b>",
    "g.nothingToday": "{dept} bo‘limida bugun muddat ham, tadbir ham yo‘q. 🎉",
    "g.nothingWeek": "{dept} bo‘limida shu haftaga hali hech narsa rejalashtirilmagan.",
    "g.noTasks": "{dept} bo‘limida ochiq vazifalar yo‘q. 🎉",
    "g.birthday": "🎂 Bugun <b>{name}</b>ning tug‘ilgan kuni — tabriklaymiz!",
    "g.kudos": "🙏 <b>{from}</b> <b>{to}</b>ga minnatdorchilik bildirdi",
    "g.stop": "🔕 Yaxshi — bu yerga boshqa yozmayman.",
    "g.notSetUp": "Bu guruh hali bo‘limga ulanmagan. Bo‘lim rahbari /setup yuborishi mumkin.",
    "gp.events": "yangi tadbirlar", "gp.projects": "yangi loyihalar", "gp.meetings": "bo‘lim uchrashuvlari",
    "gp.announcements": "e’lonlar", "gp.morning": "ertalabki xulosa", "gp.digest": "haftalik dayjest",
    "gp.celebrations": "tug‘ilgan kunlar va minnatdorchiliklar",
    "rq.meeting": "🙋 <b>{name}</b> siz bilan uchrashuv so‘ramoqda: <b>{title}</b>",
    "rq.project": "🙋 <b>{name}</b> sizdan loyihani o‘z zimmangizga olishni so‘ramoqda: <b>{title}</b>",
    "rq.pick": "Qulay vaqtni tanlang yoki rad eting:",
    "rq.due": "Muddat: {date}",
    "rq.accept": "✅ Qabul qilish", "rq.decline": "❌ Rad etish",
    "rq.accepted": "✅ <b>{name}</b> so‘rovingizni qabul qildi: <b>{title}</b>",
    "rq.needsOk": "Endi u rahbarining tasdig‘ini kutmoqda.",
    "rq.declined": "❌ <b>{name}</b> so‘rovingizni rad etdi: <b>{title}</b>",
    "rq.doneYes": "✅ Qabul qilindi · Ochish", "rq.doneNo": "❌ Rad etildi · Ochish",
  },

  ru: {
    "btn.open": "📱 Открыть",
    "btn.going": "✅ Я иду",
    "btn.goingCount": "✅ Я иду · идут: {n}",
    "btn.goingTitle": "✅ Иду: {title}",
    "btn.join": "🙋 Присоединиться: {title}",
    "btn.done": "✔️ Готово",
    "btn.here": "✅ Я на месте",
    "btn.snooze": "⏰ Напомнить завтра",
    "btn.cantCome": "🙅 Не смогу прийти",
    "btn.approve": "✅ Одобрить",
    "btn.deny": "❌ Отклонить",
    "btn.stopMorning": "🔕 Отключить утренние сообщения",
    "btn.map": "🗺 Карта",

    waiting: "⏳ Ждёт одобрения",
    due: "⏳ Срок: {date}",
    changedHead: "✏️ <b>Что изменилось</b>",
    removed: "удалено",
    "f.title": "Название", "f.status": "Статус", "f.priority": "Приоритет", "f.dueDate": "Срок",
    "f.date": "Дата", "f.time": "Время", "f.startTime": "Начало", "f.endTime": "Конец",
    "f.location": "Место", "f.city": "Город", "f.branch": "Филиал", "f.people": "Участники",
    "st.todo": "К выполнению", "st.in-progress": "В работе", "st.review": "На проверке", "st.done": "Готово",
    "st.proposed": "Предложено", "st.upcoming": "Запланировано", "st.ongoing": "Идёт сейчас", "st.completed": "Завершено",
    "st.cancelled": "Отменено", "st.denied": "Не одобрено", "st.published": "Опубликовано", "st.archived": "В архиве",
    "pr.low": "Низкий", "pr.medium": "Средний", "pr.high": "Высокий", "pr.urgent": "Срочный",

    "why.approver": "Вас просят это одобрить",
    "why.proposer": "Это ваше предложение",
    "why.lead": "Вы ведёте этот проект",
    "why.onProject": "Вы в команде этого проекта",
    "why.organiser": "Вы организатор",
    "why.going": "Вы отметили, что пойдёте",
    "why.team": "Вы в команде",
    "why.invited": "Вас пригласили",
    "why.admin": "Вы администратор",
    "why.all": "Отправлено всем участникам · настроить: /settings",
    "notice.from": "Объявление от студенческого союза",
    "idea.head": "💡 <b>Ваша идея: «{title}»</b>",
    "idea.st.new": "📬 Получено — спасибо.",
    "idea.st.reviewing": "👀 Рассматриваем.",
    "idea.st.planned": "🗓 Запланировано.",
    "idea.st.done": "✅ Сделано — спасибо!",
    "idea.st.not-now": "⏸ Пока нет.",
    "idea.ledTo": "➡️ Что из этого вышло: <b>{title}</b>",
    "idea.thanks": "🙏 Вам выразили благодарность в профиле.",
    "why.chat": "Вы в этом чате",
    "why.attended": "Вы были приглашены на эту встречу",

    remind: "📝 <b>Напоминание:</b> {title}",
    "b.self": "🎂 С днём рождения, {name}! 🎉\nВесь Студенческий союз желает вам отличного дня.",
    "b.other": "🎂 Сегодня день рождения у <b>{name}</b>! Не забудьте поздравить 🎉",
    taskDue: "📝 <b>Завтра срок задачи:</b> {title}",
    project: "📁 {title}",
    tapDone: "Уже сделали? Нажмите «Готово» ниже 👇",
    actionDue: "📝 <b>Срок завтра:</b> {text}",
    fromMeeting: "🗓 Со встречи: {title}",
    newAction: "📝 <b>Новая задача для вас:</b> {text}",
    addedBy: "✍️ Добавил(а): {name}",
    meetingTomorrow: "⏰ <b>Завтра встреча:</b> {title}",
    cantComeHint: "Не получается? Нажмите кнопку ниже, чтобы сообщить организатору.",
    eventSoon: "⏰ <b>Сегодня в {time}:</b> {title}",
    map: "🗺 Карта: {url}",
    checkIn: "🕒 <b>Начало в {time}:</b> {title}",
    checkInTap: "Нажмите, когда придёте, чтобы организатор знал, кто пришёл 👇",
    comingTap: "Придёте? Нажмите кнопку ниже, чтобы организаторы знали 👇",
    minutes: "📝 <b>Итоги встречи:</b> {title} ({date})",
    yourActions: "<b>Ваши задачи</b>",
    otherActions: "Других задач у команды: {n}",
    cancelled: "❌ <b>Отменено:</b> {title}",
    cantComeNote: "🙅 <b>{name}</b> не сможет прийти на «<b>{title}</b>» ({when})",

    "c.mention": "💬 <b>{who}</b> упомянул(а) вас в чате «<b>{where}</b>»",
    "c.msg": "💬 <b>{who}</b> в чате «<b>{where}</b>»",
    "c.photo": "📷 Фото",
    "c.poll": "📊 Опрос: {q} — голосуйте в чате",
    "c.reply": "<i>↩️ Ответьте на это сообщение, чтобы написать в чат.</i>",
    "k.thanked": "🙏 <b>{who}</b> благодарит вас",
    "k.thankedFor": "🙏 <b>{who}</b> благодарит вас за «<b>{what}</b>»",

    "m.hello": "☀️ <b>Доброе утро, {name}!</b> Ваш день:",
    "m.due": "📝 <b>Сроки</b>",
    "m.overdue": "просрочено",
    "m.today": "сегодня",
    "m.from": "со встречи «{title}»",
    "m.meetings": "🕒 <b>Встречи</b>",
    "m.events": "🎟 <b>Мероприятия</b>",
    "m.nothing": "☀️ Сегодня нет ни сроков, ни встреч. Хорошего дня 🎉",

    "o.head": "🌙 <b>Пока вас не было</b>",
    "o.more": "…и ещё {n}",

    "s.text": "🔔 <b>Что вам присылать?</b>\nНажмите на строку, чтобы включить или выключить. Запросы на одобрение и ваши задачи приходят всегда.",
    "s.on": "вкл", "s.off": "выкл",
    "s.events": "Новые мероприятия", "s.announcements": "Объявления", "s.chats": "Сообщения в чатах",
    "s.reminders": "Напоминания и итоги встреч", "s.digest": "Сводки за неделю и месяц",
    "s.social": "Благодарности и дни рождения", "s.morning": "Утреннее сообщение в 8:00",
    "s.lang": "🌐 Язык: {name}",

    "set.approved": "✅ Одобрено · Открыть", "set.approvedBy": "✅ Одобрил(а) {name} · Открыть",
    "set.declined": "❌ Отклонено · Открыть", "set.declinedBy": "❌ Отклонил(а) {name} · Открыть",
    "set.checkedIn": "✅ Вы отмечены · Открыть",
    "rep.snoozed": "⏰ Хорошо, напомню завтра.",
    "rep.toldOrganiser": "Хорошо, я сообщил организатору.",
    "rep.alreadyTold": "Организатор уже знает.",
    "rep.notInvited": "Вас нет в списке этой встречи.",
    "rep.gone": "Это уже закрыто.",
    "rep.on": "🔔 Включено", "rep.off": "🔕 Выключено",
    "g.done": "✅ {name} настроил(а) эту группу для отдела <b>{dept}</b>. Буду публиковать здесь: {list}.",
    "g.today": "☀️ <b>{dept}: сегодня</b>",
    "g.week": "🗓 <b>{dept}: эта неделя</b>",
    "g.tasks": "📝 <b>{dept}: открытые задачи</b>",
    "g.dueSec": "📝 <b>Сроки задач</b>",
    "g.nothingToday": "Сегодня в отделе {dept} нет ни сроков, ни событий. 🎉",
    "g.nothingWeek": "На этой неделе в отделе {dept} пока ничего не запланировано.",
    "g.noTasks": "В отделе {dept} нет открытых задач. 🎉",
    "g.birthday": "🎂 Сегодня день рождения у <b>{name}</b> — поздравляем!",
    "g.kudos": "🙏 <b>{from}</b> благодарит <b>{to}</b>",
    "g.stop": "🔕 Хорошо — больше не буду публиковать здесь.",
    "g.notSetUp": "Эта группа ещё не привязана к отделу. Руководитель отдела может отправить /setup.",
    "gp.events": "новые мероприятия", "gp.projects": "новые проекты", "gp.meetings": "встречи отдела",
    "gp.announcements": "объявления", "gp.morning": "утренняя сводка", "gp.digest": "еженедельный дайджест",
    "gp.celebrations": "дни рождения и благодарности",
    "rq.meeting": "🙋 <b>{name}</b> просит о встрече: <b>{title}</b>",
    "rq.project": "🙋 <b>{name}</b> просит вас взять проект: <b>{title}</b>",
    "rq.pick": "Выберите удобное время или откажитесь:",
    "rq.due": "Нужно к {date}",
    "rq.accept": "✅ Принять", "rq.decline": "❌ Отказаться",
    "rq.accepted": "✅ <b>{name}</b> принял(а) ваш запрос: <b>{title}</b>",
    "rq.needsOk": "Теперь он ждёт одобрения руководителя.",
    "rq.declined": "❌ <b>{name}</b> отклонил(а) ваш запрос: <b>{title}</b>",
    "rq.doneYes": "✅ Принято · Открыть", "rq.doneNo": "❌ Отклонено · Открыть",
  },
};

function t(lang, key, vars = {}) {
  const str = (S[lang] && S[lang][key]) || S.en[key] || key;
  return str.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? "" : String(vars[k])));
}

/* ---------- Headings: "📋 New project: …" ---------- */

const ICON = { projects: "📋", events: "📅", meetings: "🕒", announcements: "📣" };
const NOUN = {
  en: { projects: "project", events: "event", meetings: "meeting", announcements: "announcement" },
  uz: { projects: "loyiha", events: "tadbir", meetings: "uchrashuv", announcements: "e’lon" },
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const PATTERN = {
  en: { proposal: "{N} proposal", new: "New {n}", changed: "{N} changed", approved: "{N} approved", declined: "{N} not approved", cancelled: "{N} cancelled", completed: "{N} completed", deleted: "{N} deleted" },
  uz: { proposal: "{N} taklifi", new: "Yangi {n}", changed: "{N} o‘zgardi", approved: "{N} tasdiqlandi", declined: "{N} tasdiqlanmadi", cancelled: "{N} bekor qilindi", completed: "{N} yakunlandi", deleted: "{N} o‘chirildi" },
};
// Russian nouns have genders, so each heading is written out.
const RU_HEAD = {
  projects: { proposal: "Предложение проекта", new: "Новый проект", changed: "Проект изменён", approved: "Проект одобрен", declined: "Проект не одобрен", cancelled: "Проект отменён", completed: "Проект завершён", deleted: "Проект удалён" },
  events: { proposal: "Предложение мероприятия", new: "Новое мероприятие", changed: "Мероприятие изменено", approved: "Мероприятие одобрено", declined: "Мероприятие не одобрено", cancelled: "Мероприятие отменено", completed: "Мероприятие прошло", deleted: "Мероприятие удалено" },
  meetings: { proposal: "Предложение встречи", new: "Новая встреча", changed: "Встреча изменена", approved: "Встреча одобрена", declined: "Встреча не одобрена", cancelled: "Встреча отменена", completed: "Встреча завершена", deleted: "Встреча удалена" },
  announcements: { proposal: "Предложение объявления", new: "Новое объявление", changed: "Объявление изменено", approved: "Объявление одобрено", declined: "Объявление не одобрено", cancelled: "Объявление снято", completed: "Объявление опубликовано", deleted: "Объявление удалено" },
};

/** "📋 <b>New project:</b> " — the title is appended by the caller. */
function heading(lang, col, kind) {
  let label;
  if (lang === "ru") label = (RU_HEAD[col] || {})[kind];
  else {
    const L = PATTERN[lang] ? lang : "en";
    const n = (NOUN[L] || NOUN.en)[col] || "item";
    label = (PATTERN[L][kind] || PATTERN[L].changed).replace("{N}", cap(n)).replace("{n}", n);
  }
  return `${ICON[col] || "🔔"} <b>${label || kind}:</b> `;
}

/* ---------- Dates: "Mon 16 Nov, 18:00" ---------- */

const DAYS = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  uz: ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"],
  ru: ["вс", "пн", "вт", "ср", "чт", "пт", "сб"],
};
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
};

/** "2026-11-16" -> "Mon 16 Nov" (+ year when not this year in Tashkent). Unparseable -> as given. */
function fmtDate(lang, dateStr, nowMs = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
  if (!m) return String(dateStr || "");
  const L = DAYS[lang] ? lang : "en";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const day = DAYS[L][d.getUTCDay()];
  const mon = MONTHS[L][+m[2] - 1];
  const thisYear = new Date(nowMs + 5 * 3600e3).getUTCFullYear();
  const year = +m[1] !== thisYear ? ` ${m[1]}` : "";
  if (L === "uz") return `${day}, ${+m[3]}-${mon}${year}`;
  if (L === "ru") return `${day}, ${+m[3]} ${mon}${year}`;
  return `${day} ${+m[3]} ${mon}${year}`;
}

/** "Mon 16 Nov, 18:00–20:00" from a date and optional times. */
function fmtWhen(lang, dateStr, time, endTime, nowMs) {
  const hours = time ? `${time}${endTime ? `–${endTime}` : ""}` : "";
  return [dateStr ? fmtDate(lang, dateStr, nowMs) : "", hours].filter(Boolean).join(", ");
}

module.exports = { LANGS, LANG_NAME, langOf, t, heading, fmtDate, fmtWhen };
