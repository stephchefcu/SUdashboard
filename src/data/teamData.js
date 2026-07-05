const teamData = [
  {
    id: 'member-1',
    name: 'Amara Okonkwo',
    role: 'President',
    department: 'Executive',
    email: 'amara.okonkwo@university.ac.uk',
    phone: '+44 7700 100201',
    bio: 'Elected Student Union President with a passion for inclusive campus culture. Amara has led multiple cross-departmental initiatives and doubled student engagement in her first term. She believes every student deserves a voice in university governance.',
    skills: ['Leadership', 'Public Speaking', 'Strategic Planning', 'Conflict Resolution', 'Policy Development'],
    avatar: '',
    joinDate: '2024-09-15',
    year: '4th Year',
    faculty: 'Political Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/amara-okonkwo',
      instagram: 'https://instagram.com/amara.su'
    },
    level: 0,
    reportsTo: null,
    username: 'amara'
  },
  {
    id: 'member-2',
    name: 'James Whitfield',
    role: 'VP Events & Engagement',
    department: 'Events',
    email: 'james.whitfield@university.ac.uk',
    phone: '+44 7700 100202',
    bio: 'James oversees all student events, from socials to large-scale festivals. With three years of event management experience, he brings energy and meticulous organisation to every project. He is also a trained first-aider for event safety.',
    skills: ['Event Planning', 'Team Management', 'Budgeting', 'Vendor Negotiation'],
    avatar: '',
    joinDate: '2024-09-20',
    year: '3rd Year',
    faculty: 'Business',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/james-whitfield',
      instagram: 'https://instagram.com/james.events'
    },
    level: 1,
    reportsTo: 'member-1',
    username: 'james'
  },
  {
    id: 'member-3',
    name: 'Sofia Reyes',
    role: 'VP Operations',
    department: 'Executive',
    email: 'sofia.reyes@university.ac.uk',
    phone: '+44 7700 100203',
    bio: 'Sofia manages the day-to-day operations of the Student Union, including finance, marketing, and academic affairs. She streamlined the SU budgeting process, saving the union 15% in operational costs. Her background in data analytics drives evidence-based decisions.',
    skills: ['Operations Management', 'Data Analysis', 'Financial Oversight', 'Process Improvement'],
    avatar: '',
    joinDate: '2024-09-18',
    year: '3rd Year',
    faculty: 'Economics',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/sofia-reyes',
      instagram: 'https://instagram.com/sofia.ops'
    },
    level: 1,
    reportsTo: 'member-1',
    username: 'sofia'
  },
  {
    id: 'member-4',
    name: 'Daniel Osei',
    role: 'Events Officer',
    department: 'Events',
    email: 'daniel.osei@university.ac.uk',
    phone: '+44 7700 100204',
    bio: 'Daniel coordinates logistics for all SU events, from venue booking to volunteer management. He organised the most attended Freshers\' Week in the university\'s history last year. He is known for his calm demeanour under pressure.',
    skills: ['Logistics', 'Volunteer Coordination', 'Event Planning', 'Risk Assessment'],
    avatar: '',
    joinDate: '2025-01-10',
    year: '2nd Year',
    faculty: 'Hospitality Management',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/daniel-osei',
      instagram: 'https://instagram.com/daniel.events'
    },
    level: 2,
    reportsTo: 'member-2'
  },
  {
    id: 'member-5',
    name: 'Priya Sharma',
    role: 'Marketing Officer',
    department: 'Marketing',
    email: 'priya.sharma@university.ac.uk',
    phone: '+44 7700 100205',
    bio: 'Priya leads the SU\'s brand strategy, social media presence, and print campaigns. She grew the union\'s Instagram following by 40% in one semester through creative content series. Her design work has won two inter-university communication awards.',
    skills: ['Graphic Design', 'Social Media Strategy', 'Copywriting', 'Brand Management', 'Adobe Creative Suite'],
    avatar: '',
    joinDate: '2025-01-12',
    year: '2nd Year',
    faculty: 'Media Studies',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/priya-sharma',
      instagram: 'https://instagram.com/priya.creates'
    },
    level: 2,
    reportsTo: 'member-3'
  },
  {
    id: 'member-6',
    name: 'Oliver Chen',
    role: 'Finance Officer',
    department: 'Finance',
    email: 'oliver.chen@university.ac.uk',
    phone: '+44 7700 100206',
    bio: 'Oliver manages the SU\'s annual budget of over £120,000, handling allocations for societies, events, and campaigns. He introduced a transparent expense-tracking dashboard used by all departments. His attention to detail ensures every penny is accounted for.',
    skills: ['Financial Planning', 'Spreadsheet Modelling', 'Auditing', 'Budget Allocation'],
    avatar: '',
    joinDate: '2025-01-15',
    year: '3rd Year',
    faculty: 'Accounting & Finance',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/oliver-chen',
      instagram: 'https://instagram.com/oliver.finance'
    },
    level: 2,
    reportsTo: 'member-3'
  },
  {
    id: 'member-7',
    name: 'Fatima Al-Hassan',
    role: 'Welfare Officer',
    department: 'Welfare',
    email: 'fatima.alhassan@university.ac.uk',
    phone: '+44 7700 100207',
    bio: 'Fatima champions student wellbeing, running mental health campaigns and managing the peer-support volunteer network. She established the SU\'s first anonymous advice helpline for students. Her empathetic approach makes her a trusted figure across campus.',
    skills: ['Mental Health Advocacy', 'Campaign Design', 'Peer Support Training', 'Safeguarding'],
    avatar: '',
    joinDate: '2025-02-01',
    year: '2nd Year',
    faculty: 'Psychology',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/fatima-alhassan',
      instagram: 'https://instagram.com/fatima.welfare'
    },
    level: 2,
    reportsTo: 'member-2'
  },
  {
    id: 'member-8',
    name: 'Liam McCarthy',
    role: 'Academic Affairs Officer',
    department: 'Academic Affairs',
    email: 'liam.mccarthy@university.ac.uk',
    phone: '+44 7700 100208',
    bio: 'Liam represents student academic interests, liaising with faculty boards and the university senate. He successfully campaigned for extended library hours during exam season. He coordinates the course representative programme across all faculties.',
    skills: ['Academic Advocacy', 'Report Writing', 'Stakeholder Engagement', 'Policy Analysis'],
    avatar: '',
    joinDate: '2025-02-05',
    year: '3rd Year',
    faculty: 'Law',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/liam-mccarthy',
      instagram: 'https://instagram.com/liam.academic'
    },
    level: 2,
    reportsTo: 'member-3'
  },
  {
    id: 'member-9',
    name: 'Chloe Bennett',
    role: 'Events Coordinator',
    department: 'Events',
    email: 'chloe.bennett@university.ac.uk',
    phone: '+44 7700 100209',
    bio: 'Chloe assists with planning and executing SU events, focusing on socials and themed nights. She has a talent for creating immersive event experiences on tight budgets. Her upbeat personality keeps the team motivated during long setup days.',
    skills: ['Event Setup', 'Creative Theming', 'Social Media'],
    avatar: '',
    joinDate: '2025-09-10',
    year: '1st Year',
    faculty: 'English Literature',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/chloe-bennett',
      instagram: 'https://instagram.com/chloe.events'
    },
    level: 3,
    reportsTo: 'member-4'
  },
  {
    id: 'member-10',
    name: 'Raj Patel',
    role: 'Social Media Coordinator',
    department: 'Marketing',
    email: 'raj.patel@university.ac.uk',
    phone: '+44 7700 100210',
    bio: 'Raj creates engaging content for the SU\'s social channels, including reels, stories, and event coverage. He brings a knack for viral content and has a strong understanding of student culture online. He also manages the SU\'s TikTok account.',
    skills: ['Video Editing', 'Content Creation', 'Photography'],
    avatar: '',
    joinDate: '2025-09-12',
    year: '1st Year',
    faculty: 'Computer Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/raj-patel',
      instagram: 'https://instagram.com/raj.content'
    },
    level: 3,
    reportsTo: 'member-5'
  },
  {
    id: 'member-11',
    name: 'Emily Johansson',
    role: 'Budget Analyst',
    department: 'Finance',
    email: 'emily.johansson@university.ac.uk',
    phone: '+44 7700 100211',
    bio: 'Emily supports the finance team by tracking expenses, processing society funding requests, and preparing quarterly reports. She is pursuing a chartered accountancy qualification alongside her studies. Her spreadsheets are legendary within the SU.',
    skills: ['Data Entry', 'Excel Advanced', 'Financial Reporting'],
    avatar: '',
    joinDate: '2025-09-15',
    year: '2nd Year',
    faculty: 'Mathematics',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/emily-johansson',
      instagram: 'https://instagram.com/emily.numbers'
    },
    level: 3,
    reportsTo: 'member-6'
  },
  {
    id: 'member-12',
    name: 'Marcus Williams',
    role: 'Welfare Volunteer Lead',
    department: 'Welfare',
    email: 'marcus.williams@university.ac.uk',
    phone: '+44 7700 100212',
    bio: 'Marcus coordinates the peer-support volunteer team and helps run welfare drop-in sessions. He trained 20 new peer supporters this year and is passionate about reducing the stigma around mental health. He also sits on the university\'s Wellbeing Committee.',
    skills: ['Peer Mentoring', 'Workshop Facilitation', 'Active Listening'],
    avatar: '',
    joinDate: '2025-09-18',
    year: '2nd Year',
    faculty: 'Sociology',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/marcus-williams',
      instagram: 'https://instagram.com/marcus.welfare'
    },
    level: 3,
    reportsTo: 'member-7'
  },
  {
    id: 'member-13',
    name: 'Hannah O\'Brien',
    role: 'Sports Events Assistant',
    department: 'Events',
    email: 'hannah.obrien@university.ac.uk',
    phone: '+44 7700 100213',
    bio: 'Hannah specialises in organising sports tournaments, fitness challenges, and inter-university competitions. As a varsity athlete herself, she understands what makes sporting events exciting for participants and spectators alike. She manages relationships with the university\'s Athletics Union.',
    skills: ['Sports Coordination', 'Tournament Planning', 'First Aid'],
    avatar: '',
    joinDate: '2025-10-01',
    year: '1st Year',
    faculty: 'Sports Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/hannah-obrien',
      instagram: 'https://instagram.com/hannah.sports'
    },
    level: 3,
    reportsTo: 'member-4'
  },
  {
    id: 'member-14',
    name: 'Yuki Tanaka',
    role: 'Academic Representative',
    department: 'Academic Affairs',
    email: 'yuki.tanaka@university.ac.uk',
    phone: '+44 7700 100214',
    bio: 'Yuki collects and presents student feedback on course quality, assessment methods, and learning resources. She organises faculty feedback forums each semester and writes summary reports for the Academic Board. Her bilingual skills help engage international students.',
    skills: ['Research', 'Report Writing', 'Student Engagement'],
    avatar: '',
    joinDate: '2025-10-05',
    year: '2nd Year',
    faculty: 'International Relations',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/yuki-tanaka',
      instagram: 'https://instagram.com/yuki.academic'
    },
    level: 3,
    reportsTo: 'member-8'
  },
  {
    id: 'member-behruz',
    name: 'Behruz Botirov',
    role: 'Administrator',
    department: 'Executive',
    email: 'behruz.botirov@university.ac.uk',
    phone: '+44 7700 100300',
    bio: 'Lead System Administrator for the Student Union Team, managing core IT infrastructures and database workflows.',
    skills: ['Database Management', 'Security Protocols', 'React', 'Firebase'],
    avatar: '',
    joinDate: '2025-09-01',
    year: '3rd Year',
    faculty: 'Computer Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/behruz-botirov',
      instagram: 'https://instagram.com/behruz.admin'
    },
    level: 0,
    reportsTo: null,
    username: 'behruz',
    isAdmin: true,
    birthDate: '2004-05-15',
    telegram: '@behruz_botirov',
    city: 'Tashkent',
    branch: 'Main Campus',
    currentSchool: 'Academic Lyceum of WIUT',
    dreamUniversity: 'Westminster International University in Tashkent',
    major: 'Business Information Systems',
    interests: 'Coding, Cybersecurity, Databases, Table Tennis'
  },
  {
    id: 'member-admin',
    name: 'SU Admin',
    role: 'System Administrator',
    department: 'Executive',
    email: 'admin@studentunion.edu',
    phone: '+44 7700 999999',
    bio: 'Default Student Union Administrator account for system management and testing.',
    skills: ['Administration', 'Management', 'System Oversight'],
    avatar: '',
    joinDate: '2024-01-01',
    year: 'Staff',
    faculty: 'Administration',
    socialLinks: {},
    level: 0,
    reportsTo: null,
    username: 'admin',
    isAdmin: true
  }
];

export default teamData;
