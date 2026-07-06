const projectsData = [
  {
    id: 'project-1',
    title: "Freshers' Week 2026",
    description: 'Plan and execute the annual Freshers\' Week programme, including welcome fairs, campus tours, social mixers, and society sign-ups.',
    status: 'in-progress',
    priority: 'urgent',
    dueDate: '2026-09-14',
    progress: 25,
    assignedMembers: ['member-2', 'member-4', 'member-9', 'member-13'],
    createdAt: '2026-05-01',
    tags: ['planning', 'logistics', 'freshers', 'engagement']
  },
  {
    id: 'project-2',
    title: 'Annual Budget Proposal 2026-27',
    description: 'Prepare and submit the Student Union\'s annual budget proposal to the university finance board for the upcoming academic year.',
    status: 'in-progress',
    priority: 'high',
    dueDate: '2026-07-15',
    progress: 67,
    assignedMembers: ['member-3', 'member-6', 'member-11'],
    createdAt: '2026-04-10',
    tags: ['budget', 'finance', 'governance']
  },
  {
    id: 'project-3',
    title: 'Mental Health Awareness Campaign',
    description: 'Launch a month-long mental health awareness campaign featuring workshops, peer-support sessions, and social media outreach.',
    status: 'in-progress',
    priority: 'high',
    dueDate: '2026-08-20',
    progress: 33,
    assignedMembers: ['member-7', 'member-12', 'member-5', 'member-10'],
    createdAt: '2026-05-15',
    tags: ['welfare', 'campaign', 'mental-health', 'design']
  },
  {
    id: 'project-4',
    title: 'Inter-University Sports Day',
    description: 'Organise a full-day inter-university sports tournament covering football, basketball, athletics, and swimming.',
    status: 'todo',
    priority: 'medium',
    dueDate: '2026-09-28',
    progress: 10,
    assignedMembers: ['member-2', 'member-13', 'member-4'],
    createdAt: '2026-06-01',
    tags: ['sports', 'logistics', 'planning']
  },
  {
    id: 'project-5',
    title: 'Cultural Diversity Festival',
    description: 'Host a weekend cultural festival celebrating the university\'s diverse student body with food stalls, performances, and art exhibitions.',
    status: 'todo',
    priority: 'medium',
    dueDate: '2026-09-20',
    progress: 5,
    assignedMembers: ['member-1', 'member-4', 'member-9', 'member-10'],
    createdAt: '2026-06-10',
    tags: ['culture', 'diversity', 'event', 'planning']
  },
  {
    id: 'project-6',
    title: 'SU Website Redesign',
    description: 'Redesign the Student Union website to improve navigation, mobile responsiveness, and event discovery for students.',
    status: 'in-progress',
    priority: 'medium',
    dueDate: '2026-08-01',
    progress: 55,
    assignedMembers: ['member-5', 'member-10', 'member-3'],
    createdAt: '2026-03-20',
    tags: ['design', 'tech', 'marketing']
  },
  {
    id: 'project-7',
    title: 'Course Feedback Report – Summer Term',
    description: 'Compile and analyse student feedback from the summer term across all faculties and present findings to the Academic Board.',
    status: 'done',
    priority: 'low',
    dueDate: '2026-07-10',
    progress: 100,
    assignedMembers: ['member-8', 'member-14'],
    createdAt: '2026-04-25',
    tags: ['academic', 'report', 'feedback']
  },
  {
    id: 'project-8',
    title: 'Sustainability Initiative',
    description: 'Introduce reusable cup incentives, campus recycling stations, and a bike-share programme in partnership with the Estates team.',
    status: 'in-progress',
    priority: 'low',
    dueDate: '2026-08-30',
    progress: 72,
    assignedMembers: ['member-1', 'member-3', 'member-12'],
    createdAt: '2026-04-05',
    tags: ['sustainability', 'campus', 'partnership']
  },
  {
    id: 'project-9',
    title: 'Society Grants Allocation',
    description: 'Review funding applications from 45+ student societies and allocate the £18,000 grants budget for the autumn semester.',
    status: 'in-progress',
    priority: 'high',
    dueDate: '2026-07-25',
    progress: 38,
    assignedMembers: ['member-6', 'member-11', 'member-1'],
    createdAt: '2026-05-20',
    tags: ['finance', 'societies', 'budget', 'governance']
  }
];

export default projectsData;
