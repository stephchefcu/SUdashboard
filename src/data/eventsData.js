export const eventsData = [
  {
    id: 'event-1',
    title: "Freshers' Welcome Fair",
    date: '2026-09-14',
    time: '10:00',
    endTime: '16:00',
    location: 'Main Hall & Quad',
    category: 'Social',
    description: 'The flagship event of Freshers\' Week with over 80 society stalls, free food, live music, and campus tours for new students.',
    attendees: 420,
    maxAttendees: 600,
    organizer: 'member-4'
  },
  {
    id: 'event-2',
    title: 'Mental Health Workshop: Coping Strategies',
    date: '2026-08-12',
    time: '13:00',
    endTime: '15:00',
    location: 'Welfare Centre, Room 2.04',
    category: 'Welfare',
    description: 'An interactive workshop led by a clinical psychologist on stress management, mindfulness, and building resilience during term time.',
    attendees: 35,
    maxAttendees: 50,
    organizer: 'member-7'
  },
  {
    id: 'event-3',
    title: 'Summer Sports Tournament',
    date: '2026-07-18',
    time: '09:00',
    endTime: '17:00',
    location: 'University Sports Complex',
    category: 'Sports',
    description: 'A day of friendly inter-faculty competitions in football, badminton, volleyball, and table tennis with trophies and prizes.',
    attendees: 180,
    maxAttendees: 250,
    organizer: 'member-13'
  },
  {
    id: 'event-4',
    title: 'Academic Skills Bootcamp',
    date: '2026-09-16',
    time: '10:00',
    endTime: '13:00',
    location: 'Library Seminar Room B',
    category: 'Academic',
    description: 'A three-hour session covering academic writing, referencing standards, and time management tips for new and returning students.',
    attendees: 60,
    maxAttendees: 80,
    organizer: 'member-8'
  },
  {
    id: 'event-5',
    title: 'SU General Meeting',
    date: '2026-07-08',
    time: '17:00',
    endTime: '19:00',
    location: 'Lecture Theatre A',
    category: 'General',
    description: 'Termly general meeting open to all students to discuss SU policy proposals, budget updates, and upcoming campaigns.',
    attendees: 95,
    maxAttendees: 200,
    organizer: 'member-1'
  },
  {
    id: 'event-6',
    title: 'Cultural Night: Around the World',
    date: '2026-09-20',
    time: '18:00',
    endTime: '22:00',
    location: 'Student Union Building',
    category: 'Social',
    description: 'A vibrant evening celebrating global cultures with food stalls, traditional dance performances, and an international fashion show.',
    attendees: 275,
    maxAttendees: 350,
    organizer: 'member-9'
  },
  {
    id: 'event-7',
    title: 'Peer Support Training Day',
    date: '2026-08-25',
    time: '09:30',
    endTime: '16:30',
    location: 'Welfare Centre, Room 1.01',
    category: 'Welfare',
    description: 'Full-day training for new peer-support volunteers covering active listening, safeguarding protocols, and boundary-setting.',
    attendees: 22,
    maxAttendees: 30,
    organizer: 'member-12'
  },
  {
    id: 'event-8',
    title: 'Societies Funding Q&A',
    date: '2026-07-22',
    time: '14:00',
    endTime: '16:00',
    location: 'SU Meeting Room 3',
    category: 'General',
    description: 'An open session for society treasurers to ask questions about the grants process, eligible expenses, and reporting requirements.',
    attendees: 40,
    maxAttendees: 60,
    organizer: 'member-6'
  },
  {
    id: 'event-9',
    title: 'Freshers\' Film Night',
    date: '2026-09-15',
    time: '19:00',
    endTime: '22:00',
    location: 'SU Lounge',
    category: 'Social',
    description: 'A cosy outdoor screening with popcorn and blankets to help new students make friends in a relaxed, informal setting.',
    attendees: 110,
    maxAttendees: 150,
    organizer: 'member-4'
  },
  {
    id: 'event-10',
    title: 'Varsity Pre-Season Friendly',
    date: '2026-10-03',
    time: '14:00',
    endTime: '17:00',
    location: 'Main Football Pitch',
    category: 'Sports',
    description: 'A warm-up match against a neighbouring university ahead of the varsity season, with cheerleading and food trucks on-site.',
    attendees: 200,
    maxAttendees: 500,
    organizer: 'member-2'
  }
];

export const announcementsData = [
  {
    id: 'announcement-1',
    title: 'SU Office Summer Opening Hours',
    content: 'The Student Union office will operate reduced hours (10:00–14:00) from 1 July to 31 August. Online support via email and the SU portal remains available 24/7. Normal hours resume on 1 September.',
    date: '2026-06-25',
    priority: 'normal',
    pinned: true,
    author: 'member-3'
  },
  {
    id: 'announcement-2',
    title: 'Society Grant Applications Now Open',
    content: 'Applications for autumn semester society funding are open until 20 July. All registered societies can apply for grants of up to £500 for events, equipment, and travel. Visit the SU portal for the application form and guidelines.',
    date: '2026-06-20',
    priority: 'urgent',
    pinned: true,
    author: 'member-6'
  },
  {
    id: 'announcement-3',
    title: 'Freshers\' Week Volunteer Sign-Up',
    content: 'We\'re looking for 50 enthusiastic volunteers to help run Freshers\' Week events from 14–18 September. Volunteers receive a free Freshers\' hoodie and priority access to all events. Sign up through the SU website by 15 August.',
    date: '2026-06-22',
    priority: 'normal',
    pinned: false,
    author: 'member-4'
  },
  {
    id: 'announcement-4',
    title: 'Emergency: Water Disruption in SU Building',
    content: 'Due to maintenance work, water supply in the SU Building will be interrupted on 28 June between 08:00 and 12:00. The SU café will remain open with bottled water available. We apologise for the inconvenience.',
    date: '2026-06-24',
    priority: 'urgent',
    pinned: true,
    author: 'member-1'
  },
  {
    id: 'announcement-5',
    title: 'New Bike-Share Stations Installed',
    content: 'Three new bike-share stations have been installed near the Library, Sports Complex, and Student Union Building as part of our sustainability initiative. Students can register for free using their university ID. Enjoy greener commutes on campus!',
    date: '2026-06-18',
    priority: 'normal',
    pinned: false,
    author: 'member-1'
  }
];
