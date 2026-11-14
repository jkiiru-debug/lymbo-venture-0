import { jsPDF } from 'jspdf';

export interface KeyMessage {
  id: string;
  index: string;
  title: string;
  body: string;
  focusArea: string;
  impactNote: string;
}

export interface EnergySourceProfile {
  id: 'solar' | 'geothermal' | 'wind';
  name: string;
  regionExample: string;
  roleInKenya: string;
  description: string;
  youthOpportunity: string;
  keyMetricLabel: string;
  keyMetricValue: string;
}

export interface PracticalAction {
  id: 'solar' | 'conservation' | 'awareness';
  number: string;
  title: string;
  category: 'home-school' | 'community' | 'digital';
  categoryLabel: string;
  summary: string;
  checklistSteps: string[];
  imageUrl?: string;
  imageAlt?: string;
  imageCaption?: string;
}

export interface YouthPledgeRecord {
  id: string;
  name: string;
  county: string;
  subCounty: string;
  groupOrSchool: string;
  actions: PracticalAction['id'][];
  createdAt: string;
}

export const CAMPAIGN_ASSETS = {
  heroImage: '/src/assets/images/hero_kenya_solar_wind_1794685073605.jpg',
  geothermalImage: '/src/assets/images/kenya_geothermal_olkaria_1794685073657.jpg',
  youthSolarImage: '/src/assets/images/youth_solar_school_kenya_1794685075647.jpg',
  treePlantingImage: '/src/assets/images/community_tree_planting_kenya_1794685075338.jpg',
};

export const CAMPAIGN_KEY_MESSAGES: KeyMessage[] = [
  {
    id: 'environment',
    index: '01',
    title: 'Clean Energy Protects the Environment',
    body: 'Renewable energy sources such as solar, wind and geothermal power help reduce dependence on fossil fuels and lower greenhouse gas emissions.',
    focusArea: 'Emissions Reduction · Ecosystem Health',
    impactNote: 'Preserving Kenya’s forests, water towers, and air quality for future generations.'
  },
  {
    id: 'opportunities',
    index: '02',
    title: 'Renewable Energy Creates Opportunities',
    body: 'Investing in clean energy can support employment, innovation, entrepreneurship and economic development.',
    focusArea: 'Green Jobs · Youth Innovation',
    impactNote: 'From solar installation technicians to clean-tech startups and rural energy enterprises.'
  },
  {
    id: 'communities',
    index: '03',
    title: 'Sustainable Energy Supports Communities',
    body: 'Renewable energy can improve access to electricity, particularly in communities that are not fully connected to the national electricity grid.',
    focusArea: 'Off-Grid Access · Rural Resilience',
    impactNote: 'Enabling evening study for students, cold-chain storage for farmers, and local clinics.'
  }
];

export const KENYA_ENERGY_SOURCES: EnergySourceProfile[] = [
  {
    id: 'geothermal',
    name: 'Geothermal Power',
    regionExample: 'Olkaria & Menengai · Rift Valley',
    roleInKenya: 'Baseload clean electricity running 24/7',
    description:
      'Kenya is Africa’s leading geothermal producer, tapping natural volcanic heat beneath the Rift Valley to supply steady, weather-independent clean power to homes and industries.',
    youthOpportunity: 'Geoscience, plant operations, thermal engineering, and industrial park enterprise.',
    keyMetricLabel: 'Grid Reliability Role',
    keyMetricValue: 'Continuous 24/7 Baseload'
  },
  {
    id: 'solar',
    name: 'Solar Energy',
    regionExample: 'Garissa, Turkana & Off-Grid Counties',
    roleInKenya: 'Scalable power for homes, schools & mini-grids',
    description:
      'Abundant equatorial sunshine year-round makes solar energy ideal for both utility-scale parks and off-grid community systems that bring clean lighting to rural households and schools.',
    youthOpportunity: 'Solar technician training, solar study kit assembly, and pay-as-you-go entrepreneurship.',
    keyMetricLabel: 'Community Reach',
    keyMetricValue: 'Home & School Off-Grid Kits'
  },
  {
    id: 'wind',
    name: 'Wind Power',
    regionExample: 'Lake Turkana, Ngong & Kipeto Corridors',
    roleInKenya: 'High-capacity renewable generation across open ridges',
    description:
      'Strong trade-wind corridors across northern Kenya and upland ridges drive turbine farms that feed clean electricity directly into the national grid without fuel imports.',
    youthOpportunity: 'Electrical maintenance, grid telemetry, environmental monitoring, and logistics.',
    keyMetricLabel: 'Generation Scale',
    keyMetricValue: 'Utility-Scale Clean Power'
  }
];

export const PRACTICAL_ACTIONS: PracticalAction[] = [
  {
    id: 'solar',
    number: '01',
    title: 'Embrace Solar Energy',
    category: 'home-school',
    categoryLabel: 'At Home & School',
    summary:
      'Learn about solar technology and explore opportunities to use solar-powered devices at home and in schools.',
    checklistSteps: [
      'Use a solar-powered study lamp or charger for evening schoolwork instead of kerosene.',
      'Attend a hands-on solar assembly or basic electrical skills workshop in your sub-county.',
      'Encourage school science clubs to test small solar panels for lighting or water pumping.'
    ],
    imageUrl: CAMPAIGN_ASSETS.youthSolarImage,
    imageAlt: 'Young Kenyan students assembling a solar panel kit and study lamp in a school courtyard',
    imageCaption: 'Fig. 1 — Students building hands-on familiarity with portable solar kits.'
  },
  {
    id: 'conservation',
    number: '02',
    title: 'Participate in Environmental Conservation',
    category: 'community',
    categoryLabel: 'In Your Community',
    summary:
      'Join community tree-planting activities, protect forests and support waste management initiatives.',
    checklistSteps: [
      'Join a local weekend tree-planting drive with indigenous seedlings in your ward.',
      'Protect nearby riverbanks, catchment forests, and school woodlots from degradation.',
      'Participate in neighbourhood waste sorting, recycling, and clean-up campaigns.'
    ],
    imageUrl: CAMPAIGN_ASSETS.treePlantingImage,
    imageAlt: 'Kenyan youth and community members planting indigenous tree seedlings on a hillside',
    imageCaption: 'Fig. 2 — Community tree-planting restores watersheds and anchors local biodiversity.'
  },
  {
    id: 'awareness',
    number: '03',
    title: 'Spread Environmental Awareness',
    category: 'digital',
    categoryLabel: 'Digital & Club Advocacy',
    summary:
      'Use social media, school clubs and community groups to educate others about renewable energy and climate change.',
    checklistSteps: [
      'Share verified clean energy messages using #CleanEnergyKenya and #ClimateAction.',
      'Host a clean energy discussion or poster session at your school environment club.',
      'Introduce neighbours and local youth groups to practical renewable alternatives.'
    ]
  }
];

export const SOCIAL_MEDIA_POST_COPY = `POWERING KENYA'S FUTURE WITH CLEAN ENERGY!

The future of our environment depends on the choices we make today!

From solar power to geothermal energy, Kenya has enormous opportunities to build a cleaner and more sustainable future.

Young people have a role to play!

Let's embrace renewable energy, protect our natural resources and inspire our communities to take action.

One generation. One environment. One sustainable future.

#CleanEnergyKenya #RenewableEnergy #GoGreen #ClimateAction`;

export const SOCIAL_POST_SHORT_X = `The future of our environment depends on the choices we make today. From solar power to geothermal energy, Kenya has enormous opportunities to build a cleaner future — and young people have a role to play!

One generation. One environment. One sustainable future.

#CleanEnergyKenya #RenewableEnergy #GoGreen #ClimateAction`;

export const CAMPAIGN_CONCLUSION =
  "Young people are important partners in Kenya's transition towards sustainable development. Through education, innovation and community participation, they can contribute to a cleaner and more energy-secure future.";

export const INITIAL_COMMUNITY_PLEDGES: YouthPledgeRecord[] = [
  {
    id: 'pledge-1',
    name: 'Wanjiku Njoroge',
    county: 'Nakuru',
    subCounty: 'Naivasha',
    groupOrSchool: 'Rift Valley Green Youth Club',
    actions: ['solar', 'conservation', 'awareness'],
    createdAt: '2026-11-10'
  },
  {
    id: 'pledge-2',
    name: 'Hassan Abdalla',
    county: 'Mombasa',
    subCounty: 'Nyali',
    groupOrSchool: 'Coast Solar Learners Collective',
    actions: ['solar', 'awareness'],
    createdAt: '2026-11-12'
  },
  {
    id: 'pledge-3',
    name: 'Faith Chebet',
    county: 'Uasin Gishu',
    subCounty: 'Ainabkoi',
    groupOrSchool: 'Eldoret Highland Tree Planters',
    actions: ['conservation', 'awareness'],
    createdAt: '2026-11-13'
  }
];

export function downloadCampaignPosterPdf(): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(13, 74, 46); // #0D4A2E
  doc.rect(0, 0, pageWidth, 44, 'F');

  doc.setTextColor(245, 158, 11); // Amber accent
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('KENYA YOUTH CLEAN ENERGY CAMPAIGN', 20, 15);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text("Powering Kenya's Future Through Clean Energy", 20, 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(214, 234, 222);
  doc.text('One generation. One environment. One sustainable future.', 20, 36);

  let y = 58;

  // Section 1: Key Messages
  doc.setTextColor(13, 74, 46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('1. Key Campaign Messages', 20, y);
  y += 8;

  CAMPAIGN_KEY_MESSAGES.forEach((msg) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 26, 22);
    doc.text(`${msg.index}. ${msg.title}`, 20, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(68, 76, 70);
    const lines = doc.splitTextToSize(msg.body, pageWidth - 40);
    doc.text(lines, 20, y);
    y += lines.length * 5 + 5;
  });

  y += 4;
  doc.setDrawColor(214, 222, 217);
  doc.line(20, y, pageWidth - 20, y);
  y += 10;

  // Section 2: Three Practical Actions
  doc.setTextColor(13, 74, 46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('2. Three Practical Actions for Young People', 20, y);
  y += 8;

  PRACTICAL_ACTIONS.forEach((action) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 26, 22);
    doc.text(`${action.number}. ${action.title}`, 20, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(68, 76, 70);
    const lines = doc.splitTextToSize(action.summary, pageWidth - 40);
    doc.text(lines, 20, y);
    y += lines.length * 5 + 5;
  });

  y += 6;
  // Conclusion Box
  doc.setFillColor(243, 247, 244);
  doc.setDrawColor(209, 222, 214);
  doc.roundedRect(20, y, pageWidth - 40, 32, 3, 3, 'FD');

  doc.setTextColor(13, 74, 46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('CAMPAIGN CONCLUSION', 26, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(28, 36, 31);
  const conclusionLines = doc.splitTextToSize(CAMPAIGN_CONCLUSION, pageWidth - 52);
  doc.text(conclusionLines, 26, y + 15);

  // Footer
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(13, 74, 46);
  doc.text('#CleanEnergyKenya   #RenewableEnergy   #GoGreen   #ClimateAction', 20, 278);

  doc.save('Clean-Energy-Kenya-Campaign-Poster.pdf');
}

export function downloadPledgeCertificatePdf(pledge: YouthPledgeRecord): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  // Outer Border
  doc.setDrawColor(13, 74, 46);
  doc.setLineWidth(1.5);
  doc.rect(12, 12, w - 24, h - 24);

  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.5);
  doc.rect(16, 16, w - 32, h - 32);

  doc.setTextColor(217, 119, 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('YOUTH CLEAN ENERGY ACTION PLEDGE', w / 2, 36, { align: 'center' });

  doc.setTextColor(13, 74, 46);
  doc.setFontSize(24);
  doc.text("Powering Kenya's Future Through Clean Energy", w / 2, 50, { align: 'center' });

  doc.setTextColor(90, 98, 92);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text('This certifies that', w / 2, 68, { align: 'center' });

  doc.setTextColor(20, 26, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(pledge.name, w / 2, 82, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(68, 76, 70);
  const locationText = [pledge.groupOrSchool, `${pledge.subCounty}, ${pledge.county} County`].filter(Boolean).join(' · ');
  doc.text(locationText, w / 2, 92, { align: 'center' });

  doc.text('has committed to the following practical clean energy & conservation actions:', w / 2, 108, { align: 'center' });

  let ay = 122;
  const actionMap: Record<PracticalAction['id'], string> = {
    solar: '01. Embrace Solar Energy — Learn about solar technology and support clean power at home & school.',
    conservation: '02. Environmental Conservation — Join tree-planting, protect forests & support waste management.',
    awareness: '03. Spread Environmental Awareness — Educate peers via social media, school clubs & groups.'
  };

  pledge.actions.forEach((actId) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(13, 74, 46);
    doc.text(actionMap[actId], w / 2, ay, { align: 'center' });
    ay += 10;
  });

  doc.setDrawColor(214, 222, 217);
  doc.line(40, 162, w - 40, 162);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(11);
  doc.setTextColor(40, 48, 42);
  doc.text('One generation. One environment. One sustainable future.', w / 2, 174, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 108, 102);
  doc.text(`Recorded on ${pledge.createdAt} · #CleanEnergyKenya #RenewableEnergy #GoGreen #ClimateAction`, w / 2, 184, { align: 'center' });

  doc.save(`Clean-Energy-Pledge-${pledge.name.replace(/\s+/g, '-')}.pdf`);
}
