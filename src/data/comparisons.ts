export interface ComparisonRow {
  feature: string;
  fastcc: string;
  competitor: string;
}

export interface CompetitorComparison {
  slug: "sopx" | "clappia" | "uniqode";
  competitorName: string;
  headline: string;
  subheadline: string;
  metaTitle: string;
  metaDescription: string;
  pricingHighlight: string;
  source: string;
  keyDifferentiators: string[];
  rows: ComparisonRow[];
  whoShouldSwitch: {
    title: string;
    points: string[];
  };
}

export const COMPARISONS: Record<
  CompetitorComparison["slug"],
  CompetitorComparison
> = {
  sopx: {
    slug: "sopx",
    competitorName: "SOPX",
    headline: "FastCC QR vs. SOPX",
    subheadline:
      "SOPX Standard costs US$199 per month billed annually (US$2,388 a year). Monthly billing is US$249. Enterprise pricing is custom.",
    metaTitle: "FastCC QR vs. SOPX | QR inspections and SOP pricing",
    metaDescription:
      "Compare FastCC QR inspection passes with SOPX Standard at US$199 per month billed annually. Compare creation, sharing and worker access.",
    pricingHighlight: "SOPX Standard · US$199/month billed annually",
    source: "https://sopx.io/pricing/",
    keyDifferentiators: [
      "FastCC QR offers up to 10 QR codes on Free.",
      "Review each draft before printing labels for the shop floor.",
      "SOPX Standard includes three creators and viewer access.",
    ],
    rows: [
      {
        feature: "Billing",
        fastcc: "Free or one-time 30-day passes",
        competitor: "Standard is US$199/month billed annually or US$249 monthly",
      },
      {
        feature: "Procedure creation",
        fastcc: "Draft from video or paper and review each QR",
        competitor: "Create procedures from video or PDF",
      },
      {
        feature: "Worker access",
        fastcc: "Browser scan with an optional staff PIN policy",
        competitor: "Browser access and public SOP links",
      },
    ],
    whoShouldSwitch: {
      title: "When to consider FastCC QR",
      points: [
        "You need QR labels linked to equipment checks.",
        "Your supervisors need to review submitted results.",
        "You prefer a 30-day pass without automatic renewal.",
      ],
    },
  },
  clappia: {
    slug: "clappia",
    competitorName: "Clappia",
    headline: "FastCC QR vs. Clappia",
    subheadline:
      "Both support browser submissions. With Link Sharing enabled, Clappia guests can open a link or scan a QR code and submit without signing in.",
    metaTitle: "FastCC QR vs. Clappia | Browser access and QR inspections",
    metaDescription:
      "Clappia Link Sharing lets guests submit in a browser by link or QR code without login. Compare this with FastCC QR equipment checklists and optional staff PINs.",
    pricingHighlight: "Compare guest access and inspection workflows",
    source: "https://help.clappia.com/help/link-sharing",
    keyDifferentiators: [
      "FastCC QR connects labels to equipment checks.",
      "Clappia Link Sharing makes a selected app public.",
      "Check which records need staff identification before sharing a link.",
    ],
    rows: [
      {
        feature: "Guest access",
        fastcc: "Browser scan without sign-in on open checklists",
        competitor: "Guest browser submissions by link or QR with Link Sharing enabled",
      },
      {
        feature: "Access settings",
        fastcc: "Workspace staff PIN option",
        competitor: "Public links can be disabled for each app",
      },
      {
        feature: "Distribution",
        fastcc: "Printable equipment labels and paid bulk sticker sheets",
        competitor: "Downloadable QR for the shared app",
      },
    ],
    whoShouldSwitch: {
      title: "When to consider FastCC QR",
      points: [
        "Your starting point is a paper checklist or procedure video.",
        "You need printable equipment labels.",
        "You want inspection results and photo flags in a supervisor view.",
      ],
    },
  },
  uniqode: {
    slug: "uniqode",
    competitorName: "Uniqode",
    headline: "FastCC QR vs. Uniqode",
    subheadline:
      "Compare QR campaigns and digital forms with equipment checks and inspection logs.",
    metaTitle: "FastCC QR vs. Uniqode | QR workflows",
    metaDescription:
      "Compare QR workflows for marketing campaigns, lead collection, inspection checklists and shop-floor procedures.",
    pricingHighlight: "Compare QR use cases and plans",
    source: "https://www.uniqode.com/pricing",
    keyDifferentiators: [
      "FastCC QR links equipment to procedures and inspections.",
      "Uniqode supports campaign analytics and online forms.",
      "Check plan limits for your expected QR and response volume.",
    ],
    rows: [
      {
        feature: "QR use",
        fastcc: "Equipment labels and mobile checklists",
        competitor: "Dynamic QR codes and digital campaigns",
      },
      {
        feature: "Data collection",
        fastcc: "Inspection answers and supervisor reports",
        competitor: "Forms and lead collection",
      },
    ],
    whoShouldSwitch: {
      title: "When to consider FastCC QR",
      points: [
        "You need a printed code for each asset.",
        "Your team reviews equipment checks after each shift.",
        "Workers need a multilingual inspection interface.",
      ],
    },
  },
};

export const COMPARISON_LIST: CompetitorComparison[] = [
  COMPARISONS.sopx,
  COMPARISONS.clappia,
  COMPARISONS.uniqode,
];
