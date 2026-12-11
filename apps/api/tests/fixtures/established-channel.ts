/**
 * A realistic established YouTube channel for end-to-end checks of the established-creator path:
 * 60 long-form fitness videos over 18 months (a few too new to have matured, a few too old to
 * count), an audience split across markets, and one mature campaign result. Values are fixed
 * (seeded), fictional and only used in tests; nothing here is presented to users as data.
 */

/** Deterministic PRNG so the channel is the same on every run. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOPICS = [
  "Full body dumbbell workout at home",
  "Push pull legs split for beginners",
  "How I meal prep high protein lunches",
  "Leg day mistakes that stall your gains",
  "20 minute HIIT workout, no equipment",
  "What I eat in a day to build muscle",
  "Best budget home gym gear",
  "Upper body hypertrophy workout",
  "Morning mobility routine for lifters",
  "Protein shake recipes that taste good",
  "Glute workout with resistance bands",
  "How to deadlift with perfect form",
];

export interface FixtureVideo {
  externalId: string;
  title: string;
  description: string;
  views: number;
  likes: number;
  comments: number;
  publishedAt: string;
  durationSeconds: number;
}

/** Videos every 9 days, newest first, ages 4 to 535 days at `now`. */
export function establishedVideos(now: Date, count = 60): FixtureVideo[] {
  const rand = mulberry32(20261211);
  return Array.from({ length: count }, (_, i) => {
    const age = 4 + i * 9;
    // Older videos have had longer to collect views; spread is wide, as on real channels.
    const base = 24_000 + rand() * 36_000;
    const views = Math.round(base * Math.min(1.6, 0.35 + Math.log10(1 + age) / 2.2));
    return {
      externalId: `est${String(i).padStart(3, "0")}`,
      title: `${TOPICS[i % TOPICS.length]} ${i > 11 ? `(part ${Math.floor(i / 12) + 1})` : ""}`.trim(),
      description: "Sets, reps and the gear I use. Links in the description.",
      views,
      likes: Math.round(views * (0.03 + rand() * 0.02)),
      comments: Math.round(views * (0.002 + rand() * 0.002)),
      publishedAt: new Date(now.getTime() - age * 86_400_000).toISOString(),
      durationSeconds: 540 + Math.round(rand() * 900),
    };
  });
}

export const establishedGeography = { US: 0.52, GB: 0.12, CA: 0.08, AU: 0.06, DE: 0.05, IN: 0.07, OTHER: 0.1 };
export const establishedAge = { "18-24": 0.31, "25-34": 0.42, "35-44": 0.18, "45-54": 0.09 };

export function establishedProfile(now: Date) {
  return {
    creatorName: "Established Creator",
    channelName: "Iron & Oats",
    platform: "youtube",
    channelUrl: "https://www.youtube.com/@ironandoats",
    subscribers: 184_000,
    medianViews: 41_000,
    uploadsPerMonth: 3.3,
    primaryNiche: "fitness",
    secondaryNiches: ["nutrition"],
    geography: establishedGeography,
    ageDistribution: establishedAge,
    videos: establishedVideos(now),
    videoSource: "csv_import",
  };
}

/** Median of the videos the engine treats as comparable: long-form, 30 to 400 days old. */
export function matureMedian(videos: FixtureVideo[], now: Date, windowDays = 30) {
  const views = videos
    .filter((v) => {
      const age = (now.getTime() - new Date(v.publishedAt).getTime()) / 86_400_000;
      return age >= windowDays && age <= 400;
    })
    .map((v) => v.views)
    .sort((a, b) => a - b);
  const mid = views.length / 2;
  return { count: views.length, median: views.length % 2 ? views[Math.floor(mid)]! : (views[mid - 1]! + views[mid]!) / 2 };
}
