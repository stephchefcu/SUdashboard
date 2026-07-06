const teamData = [
  {
    id: 'member-1',
    name: 'Amara Okonkwo',
    role: 'President',
    department: 'Executive',
    email: 'amara.okonkwo@university.ac.uk',
    phone: '+44 7700 100201',
    skills: ['Leadership', 'Public Speaking', 'Strategic Planning', 'Conflict Resolution', 'Policy Development'],
    avatar: '',
    joinDate: '2024-09-15',
    faculty: 'Political Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/amara-okonkwo',
      instagram: 'https://instagram.com/amara.su'
    },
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
    skills: ['Event Planning', 'Team Management', 'Budgeting', 'Vendor Negotiation'],
    avatar: '',
    joinDate: '2024-09-20',
    faculty: 'Business',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/james-whitfield',
      instagram: 'https://instagram.com/james.events'
    },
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
    skills: ['Operations Management', 'Data Analysis', 'Financial Oversight', 'Process Improvement'],
    avatar: '',
    joinDate: '2024-09-18',
    faculty: 'Economics',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/sofia-reyes',
      instagram: 'https://instagram.com/sofia.ops'
    },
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
    skills: ['Logistics', 'Volunteer Coordination', 'Event Planning', 'Risk Assessment'],
    avatar: '',
    joinDate: '2025-01-10',
    faculty: 'Hospitality Management',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/daniel-osei',
      instagram: 'https://instagram.com/daniel.events'
    },
    reportsTo: 'member-2'
  },
  {
    id: 'member-5',
    name: 'Priya Sharma',
    role: 'Marketing Officer',
    department: 'Marketing',
    email: 'priya.sharma@university.ac.uk',
    phone: '+44 7700 100205',
    skills: ['Graphic Design', 'Social Media Strategy', 'Copywriting', 'Brand Management', 'Adobe Creative Suite'],
    avatar: '',
    joinDate: '2025-01-12',
    faculty: 'Media Studies',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/priya-sharma',
      instagram: 'https://instagram.com/priya.creates'
    },
    reportsTo: 'member-3'
  },
  {
    id: 'member-6',
    name: 'Oliver Chen',
    role: 'Finance Officer',
    department: 'Finance',
    email: 'oliver.chen@university.ac.uk',
    phone: '+44 7700 100206',
    skills: ['Financial Planning', 'Spreadsheet Modelling', 'Auditing', 'Budget Allocation'],
    avatar: '',
    joinDate: '2025-01-15',
    faculty: 'Accounting & Finance',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/oliver-chen',
      instagram: 'https://instagram.com/oliver.finance'
    },
    reportsTo: 'member-3'
  },
  {
    id: 'member-7',
    name: 'Fatima Al-Hassan',
    role: 'Welfare Officer',
    department: 'Welfare',
    email: 'fatima.alhassan@university.ac.uk',
    phone: '+44 7700 100207',
    skills: ['Mental Health Advocacy', 'Campaign Design', 'Peer Support Training', 'Safeguarding'],
    avatar: '',
    joinDate: '2025-02-01',
    faculty: 'Psychology',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/fatima-alhassan',
      instagram: 'https://instagram.com/fatima.welfare'
    },
    reportsTo: 'member-2'
  },
  {
    id: 'member-8',
    name: 'Liam McCarthy',
    role: 'Academic Affairs Officer',
    department: 'Academic Affairs',
    email: 'liam.mccarthy@university.ac.uk',
    phone: '+44 7700 100208',
    skills: ['Academic Advocacy', 'Report Writing', 'Stakeholder Engagement', 'Policy Analysis'],
    avatar: '',
    joinDate: '2025-02-05',
    faculty: 'Law',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/liam-mccarthy',
      instagram: 'https://instagram.com/liam.academic'
    },
    reportsTo: 'member-3'
  },
  {
    id: 'member-9',
    name: 'Chloe Bennett',
    role: 'Events Coordinator',
    department: 'Events',
    email: 'chloe.bennett@university.ac.uk',
    phone: '+44 7700 100209',
    skills: ['Event Setup', 'Creative Theming', 'Social Media'],
    avatar: '',
    joinDate: '2025-09-10',
    faculty: 'English Literature',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/chloe-bennett',
      instagram: 'https://instagram.com/chloe.events'
    },
    reportsTo: 'member-4'
  },
  {
    id: 'member-10',
    name: 'Raj Patel',
    role: 'Social Media Coordinator',
    department: 'Marketing',
    email: 'raj.patel@university.ac.uk',
    phone: '+44 7700 100210',
    skills: ['Video Editing', 'Content Creation', 'Photography'],
    avatar: '',
    joinDate: '2025-09-12',
    faculty: 'Computer Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/raj-patel',
      instagram: 'https://instagram.com/raj.content'
    },
    reportsTo: 'member-5'
  },
  {
    id: 'member-11',
    name: 'Emily Johansson',
    role: 'Budget Analyst',
    department: 'Finance',
    email: 'emily.johansson@university.ac.uk',
    phone: '+44 7700 100211',
    skills: ['Data Entry', 'Excel Advanced', 'Financial Reporting'],
    avatar: '',
    joinDate: '2025-09-15',
    faculty: 'Mathematics',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/emily-johansson',
      instagram: 'https://instagram.com/emily.numbers'
    },
    reportsTo: 'member-6'
  },
  {
    id: 'member-12',
    name: 'Marcus Williams',
    role: 'Welfare Volunteer Lead',
    department: 'Welfare',
    email: 'marcus.williams@university.ac.uk',
    phone: '+44 7700 100212',
    skills: ['Peer Mentoring', 'Workshop Facilitation', 'Active Listening'],
    avatar: '',
    joinDate: '2025-09-18',
    faculty: 'Sociology',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/marcus-williams',
      instagram: 'https://instagram.com/marcus.welfare'
    },
    reportsTo: 'member-7'
  },
  {
    id: 'member-13',
    name: 'Hannah O\'Brien',
    role: 'Sports Events Assistant',
    department: 'Events',
    email: 'hannah.obrien@university.ac.uk',
    phone: '+44 7700 100213',
    skills: ['Sports Coordination', 'Tournament Planning', 'First Aid'],
    avatar: '',
    joinDate: '2025-10-01',
    faculty: 'Sports Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/hannah-obrien',
      instagram: 'https://instagram.com/hannah.sports'
    },
    reportsTo: 'member-4'
  },
  {
    id: 'member-14',
    name: 'Yuki Tanaka',
    role: 'Academic Representative',
    department: 'Academic Affairs',
    email: 'yuki.tanaka@university.ac.uk',
    phone: '+44 7700 100214',
    skills: ['Research', 'Report Writing', 'Student Engagement'],
    avatar: '',
    joinDate: '2025-10-05',
    faculty: 'International Relations',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/yuki-tanaka',
      instagram: 'https://instagram.com/yuki.academic'
    },
    reportsTo: 'member-8'
  },
  {
    id: 'member-behruz',
    name: 'Behruz Botirov',
    role: 'Administrator',
    department: 'Executive',
    email: 'behruz.botirov@university.ac.uk',
    phone: '+44 7700 100300',
    skills: ['Database Management', 'Security Protocols', 'React', 'Firebase'],
    avatar: '',
    joinDate: '2025-09-01',
    faculty: 'Computer Science',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/behruz-botirov',
      instagram: 'https://instagram.com/behruz.admin'
    },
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
    skills: ['Administration', 'Management', 'System Oversight'],
    avatar: '',
    joinDate: '2024-01-01',
    faculty: 'Administration',
    socialLinks: {},
    reportsTo: null,
    username: 'admin',
    isAdmin: true
  }
];

export default teamData;
