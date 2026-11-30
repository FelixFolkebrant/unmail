import type { Case, Category, Mail } from '../shared/types.ts';
import type { Store } from './store.ts';

const day = (date: number, time = '09:00') => `2026-11-${String(date).padStart(2, '0')}T${time}:00+01:00`;
export function seedDemo(store: Store) {
  if (store.account('demo')) return;
  store.saveAccount({ id: 'demo', name: 'Felix', email: 'felix@example.com', demo: true, connected: true });
  const make = (
    id: string,
    category: Category,
    props: Partial<Case> & Pick<Case, 'title' | 'who'>,
    bodies?: string[],
  ) => {
    const item: Case = {
      accountId: 'demo',
      id,
      category,
      status: category === 'updates' ? 'unseen' : 'open',
      summary: '',
      email: `${props.who.toLowerCase().replaceAll(/[^a-z]/g, '')}@example.com`,
      source: props.who,
      context: '',
      updatedAt: day(18),
      kind: category === 'tracking' ? 'delivery' : category === 'tasks' ? 'general' : 'conversation',
      details: '',
      identifiers: [],
      entities: [props.who],
      topics: [],
      notes: [],
      documents: [],
      draft: '',
      ...props,
    };
    store.saveCase(item);
    const texts = bodies || [item.details || item.summary];
    texts.forEach((body, i) => {
      const outgoing =
        category === 'conversations' && (i === 1 || (item.status === 'waiting' && i === texts.length - 1));
      const mail: Mail = {
        id: `${id}-m${i}`,
        accountId: 'demo',
        threadId: `${id}-t${category === 'updates' ? i : 0}`,
        subject: item.title,
        from: outgoing ? 'You' : item.who,
        fromEmail: outgoing ? 'felix@example.com' : item.email,
        to: outgoing ? item.email : 'felix@example.com',
        body,
        snippet: body.split('\n')[0],
        receivedAt: i === texts.length - 1 ? item.updatedAt : day(17, `1${i}:30`),
        outgoing,
        inInbox: category !== 'unimportant',
        labels: [`Unmail/${category}`],
        attachments: [],
      };
      store.saveMessage(mail);
      store.associate('demo', mail.threadId, id);
    });
  };
  make(
    'payment',
    'tasks',
    {
      title: 'Update your payment method',
      who: 'Notion',
      source: 'Notion',
      context: 'Workspace payment failed',
      kind: 'Billing',
      dueAt: day(15, '23:59'),
      updatedAt: day(18, '09:14'),
      email: 'billing@makenotion.com',
      details:
        'Notion could not charge your card. Update your billing details to avoid losing access to your workspace.',
      action: { label: 'Open billing page', url: 'https://www.notion.so/profile/billing' },
    },
    ['We couldn’t process your payment. Please update your payment method to keep your workspace active.'],
  );
  make('course', 'tasks', {
    title: 'Confirm your course enrollment',
    who: 'Design Academy',
    context: 'Keep your reserved place',
    dueAt: day(18, '18:00'),
    updatedAt: day(18, '08:32'),
    details:
      'Confirm your place in Advanced Product Design before 18:00 today. Your reserved seat will be released after the deadline.',
    action: { label: 'View enrollment email', url: '' },
  });
  make('scope', 'tasks', {
    title: 'Approve the revised project scope',
    who: 'Maya Chen',
    context: 'Website refresh',
    dueAt: day(19),
    updatedAt: day(18, '09:18'),
    details:
      'Maya has shared a smaller scope for the website refresh. Review the revised deliverables and confirm whether the team can move ahead.',
  });
  make('portfolio', 'tasks', {
    title: 'Send your portfolio',
    who: 'Northstar',
    context: 'Product designer application',
    dueAt: day(19, '17:00'),
    updatedAt: day(17, '14:20'),
    details:
      'The Northstar team would like to see a selection of your recent work before the next interview. Send a link to your portfolio.',
  });
  make('invoice', 'tasks', {
    title: 'Review the November invoice',
    who: 'Figma',
    context: 'Your monthly billing summary',
    dueAt: day(20, '17:00'),
    updatedAt: day(17, '10:10'),
    kind: 'Billing',
    details:
      'Your November workspace invoice is ready. Review the seats and total before the next billing cycle.',
    action: { label: 'View invoice', url: 'https://www.figma.com/files' },
  });
  make('renew', 'tasks', {
    title: 'Decide whether to renew your plan',
    who: 'Readwise',
    context: 'Annual subscription ending soon',
    updatedAt: day(13, '12:20'),
    details:
      'Your annual Readwise subscription is coming up for renewal. Review your plan and choose whether to continue.',
    action: { label: 'Manage subscription', url: 'https://readwise.io/accounts/subscription' },
  });
  make(
    'github',
    'updates',
    {
      title: '4 pull requests merged',
      who: 'GitHub',
      context: 'Website refresh',
      source: 'GitHub',
      kind: 'GitHub',
      updatedAt: day(18, '10:42'),
      summary: 'Navigation, search and accessibility fixes landed.',
      topics: ['website refresh'],
      entities: ['GitHub', 'Alex Johnson', 'Maya Chen', 'Daniel Kim'],
    },
    [
      'Search is now faster\n#142 · Alex Johnson',
      'Keyboard navigation improved\n#140 · Maya Chen',
      'Mobile menu fixed\n#138 · Alex Johnson',
      'New navigation released\n#137 · Daniel Kim',
    ],
  );
  make(
    'courses',
    'updates',
    {
      title: '3 course updates',
      who: 'Design Academy',
      context: '3 courses',
      updatedAt: day(18, '09:20'),
      summary: 'Two new lessons and a recording are ready.',
      kind: 'Courses',
    },
    [
      'Design systems: a new lesson is ready\nChapter 4 · Components and patterns',
      'Product strategy: lesson 6 is live\nChapter 6 · Measuring outcomes',
      'Your workshop recording is ready\nResearch methods · November workshop',
    ],
  );
  make(
    'policies',
    'updates',
    {
      title: '2 policy updates',
      who: 'Notion + Google Workspace',
      updatedAt: day(18, '08:45'),
      summary: 'Privacy and storage changes. No action required.',
      kind: 'Policies',
    },
    [
      'Notion updated its privacy policy\nChanges take effect on 1 December.',
      'Google Workspace storage policy update\nYour current storage allocation is unchanged.',
    ],
  );
  make(
    'receipts',
    'updates',
    {
      title: 'November receipts',
      who: 'Figma + Linear + Readwise',
      updatedAt: day(17, '15:00'),
      summary: '3 successful payments',
      kind: 'Receipts',
    },
    [
      'Figma · November payment received\n$15.00 · Paid 17 November',
      'Linear · Workspace payment received\n$10.00 · Paid 17 November',
      'Readwise · Payment received\n$8.99 · Paid 16 November',
    ],
  );
  make('headphones', 'tracking', {
    title: 'Sony WH-1000XM5 headphones',
    who: 'DHL · Amazon',
    source: 'DHL · Amazon',
    updatedAt: day(18, '11:20'),
    kind: 'Delivery',
    details: 'Your parcel is ready for collection at DHL ServicePoint · Central Market.',
    identifiers: [{ type: 'tracking', issuer: 'DHL', value: 'DHL-829104365' }],
    tracking: {
      stage: 'Ready for pickup',
      stages: ['Confirmed', 'Receipt', 'Shipped', 'Out for delivery', 'Ready for pickup'],
      deadline: day(19, '20:00'),
      location: 'DHL ServicePoint · Central Market',
      address: 'Storgatan 12 · Open today until 20:00',
      event: 'Your parcel is ready for collection at DHL ServicePoint · Central Market.',
      carrier: 'DHL',
    },
  });
  make('chair', 'tracking', {
    title: 'Desk chair',
    who: 'PostNord · IKEA',
    source: 'PostNord · IKEA',
    updatedAt: day(18, '09:05'),
    kind: 'Delivery',
    tracking: {
      stage: 'In transit',
      stages: ['Confirmed', 'In transit'],
      deadline: day(19, '18:00'),
      event: 'Your order has left the distribution center and is on its way.',
      carrier: 'PostNord',
    },
  });
  make('application', 'tracking', {
    title: 'Application: Northstar',
    who: 'Northstar',
    source: 'Northstar',
    context: 'Product designer',
    updatedAt: day(17, '14:20'),
    kind: 'Job application',
    tracking: {
      stage: 'In review',
      stages: ['Applied', 'In review'],
      event:
        'Thank you for applying. Our team is reviewing your application and will be in touch with the next steps.',
    },
    topics: ['product designer'],
    entities: ['Northstar'],
  });
  make('refund', 'tracking', {
    title: 'Refund: Readwise · $49',
    who: 'Readwise',
    source: 'Readwise',
    context: 'Annual plan',
    kind: 'Refund',
    updatedAt: day(13, '12:15'),
    tracking: {
      stage: 'Processing',
      stages: ['Requested', 'Approved', 'Processing'],
      deadline: day(20, '17:00'),
      event:
        'Your refund of $49 has been approved and is being processed. It should appear in your account within 5–7 business days.',
    },
  });
  make(
    'sarah',
    'conversations',
    {
      title: 'Confirm your second interview',
      who: 'Sarah Mitchell',
      context: 'Product designer',
      source: 'Interview',
      updatedAt: day(18, '10:42'),
      summary: 'Thursday at 14:00 works. Please confirm.',
      details: 'Sarah proposed Thursday, 19 Nov at 14:00.',
      draft: 'Thursday at 14:00 works perfectly. Looking forward to speaking with you!',
      nextAction: {
        label: 'Awaiting your confirmation',
        title: 'Sarah proposed Thursday, 19 Nov at 14:00.',
        description: 'You preferred Thursday. She’s waiting for a final confirmation.',
      },
    },
    [
      'We’d love to invite you to a second interview. Would Wednesday or Thursday work for you?\n\nBest, Sarah',
      'Thursday would be great. What time were you thinking?',
      'Thursday at 14:00 works perfectly. Could you confirm this works for you?\n\nBest, Sarah',
    ],
  );
  make(
    'alex',
    'conversations',
    {
      title: 'Feedback on the website refresh',
      who: 'Alex Johnson',
      source: 'Website refresh',
      status: 'waiting',
      updatedAt: day(17, '16:15'),
      summary: 'You: I’ve updated the designs with your feedback.',
      nextAction: {
        label: 'Waiting for Alex',
        title: 'The updated designs are ready for review.',
        description: 'Alex is reviewing your latest changes.',
      },
    },
    [
      'The new direction looks great. Could we make the header a little more compact?',
      'I’ve updated the designs with your feedback. Let me know what you think.',
    ],
  );
  make(
    'maya',
    'conversations',
    {
      title: 'Approve the revised project scope',
      who: 'Maya Chen',
      source: 'Website refresh',
      updatedAt: day(18, '09:18'),
      summary: 'Can we move ahead with the smaller scope?',
      draft: 'The revised scope looks good to me. Let’s move ahead.',
      topics: ['website refresh'],
    },
    ['I’ve revised the project scope based on our discussion. Can we move ahead with the smaller scope?'],
  );
  make(
    'emma',
    'conversations',
    {
      title: 'Find a time to catch up',
      who: 'Emma Wilson',
      source: 'Catch up',
      updatedAt: day(17, '12:00'),
      summary: 'Are you free for a quick call this week?',
      draft: 'I’d love to catch up. Would Friday afternoon work for you?',
    },
    ['Are you free for a quick call this week? Would love to hear how things are going.'],
  );
  make(
    'daniel',
    'conversations',
    {
      title: 'Review the partnership proposal',
      who: 'Daniel Kim',
      source: 'Partnership',
      status: 'waiting',
      updatedAt: day(13, '15:00'),
      summary: 'You: The proposal looks good. A few questions…',
    },
    [
      'Here’s the partnership proposal we discussed.',
      'The proposal looks good. A few questions about the timeline — could you share a little more detail?',
    ],
  );
  make(
    'nina',
    'conversations',
    {
      title: 'Share the final handoff files',
      who: 'Nina Patel',
      source: 'Design handoff',
      updatedAt: day(13, '10:00'),
      summary: 'Could you send the latest version by Friday?',
      draft: 'Of course. I’ll send the latest handoff files by Friday.',
    },
    [
      'Could you send the latest version of the handoff files by Friday? The engineering team is ready to start.',
    ],
  );
  make(
    'support',
    'conversations',
    {
      title: 'Your refund is on its way',
      who: 'Support team',
      source: 'Readwise',
      status: 'waiting',
      updatedAt: day(12, '11:00'),
      summary: 'We’ve processed your refund of $49.00.',
    },
    [
      'We’ve processed your refund of $49.00. It should reach your original payment method within 5–7 business days.',
    ],
  );
  make(
    'oliver',
    'conversations',
    {
      title: 'Thanks for the introduction',
      who: 'Oliver Reed',
      source: 'Introduction',
      status: 'resolved',
      updatedAt: day(11, '13:40'),
      summary: 'Thanks again. I’ll reach out to them this week.',
    },
    ['Thanks again for the introduction. I’ll reach out to them this week.'],
  );
  make('uncertain', 'updates', {
    title: 'A quick thought about next month',
    who: 'Jordan Lee',
    status: 'uncertain',
    updatedAt: day(18, '11:35'),
    summary: 'I have something in mind for next month. Let’s revisit it.',
    confidence: 0.46,
    details: 'I have something in mind for next month. Let’s revisit it when we have a little more space.',
  });
  make('newsletter', 'unimportant', {
    title: 'Your weekly design reading list',
    who: 'Design Weekly',
    updatedAt: day(18, '07:00'),
    summary: 'Five articles to bookmark this week.',
  });
  make('sale', 'unimportant', {
    title: 'Early access to our winter sale',
    who: 'Everlane',
    updatedAt: day(17, '07:30'),
    summary: 'Shop the winter collection with 20% off.',
  });
  make('digest', 'unimportant', {
    title: 'This week in your network',
    who: 'LinkedIn',
    updatedAt: day(16, '08:00'),
    summary: 'See what your connections have been sharing.',
  });
}
