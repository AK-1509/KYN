/**
 * Canonical commercial taxonomy shared by the sponsor catalog, content classifier,
 * benchmark registry and forecasting engine. Keep in sync with
 * packages/sponsor-catalog/SEED_FORMAT.md.
 */

export const INDUSTRIES = [
  "fitness_nutrition_wellness",
  "software_productivity",
  "gaming_entertainment",
  "consumer_technology",
  "lifestyle_personal_care",
  "education_professional",
] as const;
export type Industry = (typeof INDUSTRIES)[number];

export const INDUSTRY_LABELS: Record<Industry, string> = {
  fitness_nutrition_wellness: "Fitness, nutrition & wellness",
  software_productivity: "Software & productivity",
  gaming_entertainment: "Gaming & entertainment",
  consumer_technology: "Consumer technology",
  lifestyle_personal_care: "Lifestyle & personal care",
  education_professional: "Education & professional development",
};

export const VERTICALS: Record<Industry, readonly string[]> = {
  fitness_nutrition_wellness: [
    "supplements",
    "meal_kits",
    "fitness_equipment",
    "activewear",
    "wellness_apps",
    "functional_beverages",
    "sleep",
    "functional_foods",
    "non_alcoholic_beverages",
    "grocery_delivery",
  ],
  software_productivity: [
    "vpn_security",
    "productivity_saas",
    "website_builders",
    "password_managers",
    "personal_finance",
    "creator_tools",
    "cloud_storage",
    "ai_tools",
  ],
  gaming_entertainment: [
    "mobile_games",
    "pc_console_games",
    "streaming_services",
    "gaming_peripherals",
    "audiobooks_media",
    "gaming_software",
  ],
  consumer_technology: [
    "audio",
    "smart_home",
    "computing_accessories",
    "mobile_accessories",
    "cameras_creator_gear",
    "portable_power",
  ],
  lifestyle_personal_care: [
    "grooming",
    "fragrance",
    "skincare",
    "apparel",
    "home_goods",
    "subscription_boxes",
    "travel",
  ],
  education_professional: [
    "online_courses",
    "language_learning",
    "coding_education",
    "books",
    "career_services",
  ],
};

export const VERTICAL_LABELS: Record<string, string> = {
  supplements: "Supplements",
  meal_kits: "Meal kits & prepared food",
  fitness_equipment: "Fitness equipment",
  activewear: "Activewear",
  wellness_apps: "Wellness apps & wearables",
  functional_beverages: "Functional beverages",
  sleep: "Sleep",
  functional_foods: "Functional foods",
  non_alcoholic_beverages: "Non-alcoholic beverages",
  grocery_delivery: "Grocery delivery",
  vpn_security: "VPN & privacy",
  productivity_saas: "Productivity software",
  website_builders: "Website builders & hosting",
  password_managers: "Password managers",
  personal_finance: "Personal finance",
  creator_tools: "Creator tools",
  cloud_storage: "Cloud storage & backup",
  ai_tools: "AI tools",
  mobile_games: "Mobile games",
  pc_console_games: "PC & console games",
  streaming_services: "Streaming services",
  gaming_peripherals: "Gaming peripherals",
  audiobooks_media: "Audiobooks & media",
  gaming_software: "Gaming software",
  portable_power: "Portable power",
  audio: "Audio",
  smart_home: "Smart home",
  computing_accessories: "Computing accessories",
  mobile_accessories: "Mobile accessories",
  cameras_creator_gear: "Cameras & creator gear",
  grooming: "Grooming",
  fragrance: "Fragrance",
  skincare: "Skincare",
  apparel: "Apparel",
  home_goods: "Home goods",
  subscription_boxes: "Subscription boxes",
  travel: "Travel",
  online_courses: "Online courses",
  language_learning: "Language learning",
  coding_education: "Coding education",
  books: "Books & summaries",
  career_services: "Career services",
};

export function verticalLabel(slug: string): string {
  return VERTICAL_LABELS[slug] ?? slug.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function industryOfVertical(vertical: string): Industry | null {
  for (const ind of INDUSTRIES) if (VERTICALS[ind].includes(vertical)) return ind;
  return null;
}

/** Content niches for creators (hierarchical: niche -> topics). */
export const CONTENT_NICHES = {
  fitness: {
    label: "Fitness",
    topics: [
      "workout_tutorials",
      "fitness_education",
      "equipment_comparisons",
      "fitness_entertainment",
      "transformation_vlogs",
    ],
  },
  nutrition: {
    label: "Nutrition",
    topics: ["nutrition_education", "supplement_reviews", "meal_prep_recipes", "what_i_eat"],
  },
  technology: {
    label: "Technology",
    topics: ["tech_reviews", "tutorials_howto", "setup_tours", "tech_news", "software_productivity"],
  },
  gaming: {
    label: "Gaming",
    topics: ["lets_play", "game_reviews", "esports_competitive", "gaming_news", "gaming_hardware"],
  },
  lifestyle: {
    label: "Lifestyle",
    topics: ["daily_vlogs", "routines", "fashion_style", "grooming_beauty", "home_decor", "travel"],
  },
  education: {
    label: "Education",
    topics: ["explainers", "study_tips", "career_advice", "language_learning", "personal_finance"],
  },
} as const;
export type ContentNiche = keyof typeof CONTENT_NICHES;
export const NICHE_KEYS = Object.keys(CONTENT_NICHES) as ContentNiche[];

export const TOPIC_LABELS: Record<string, string> = {
  workout_tutorials: "Workout tutorials",
  fitness_education: "Fitness education",
  equipment_comparisons: "Equipment comparisons",
  fitness_entertainment: "Fitness entertainment",
  transformation_vlogs: "Transformation vlogs",
  nutrition_education: "Nutrition education",
  supplement_reviews: "Supplement reviews",
  meal_prep_recipes: "Meal prep & recipes",
  what_i_eat: "What I eat",
  tech_reviews: "Tech reviews",
  tutorials_howto: "Tutorials & how-to",
  setup_tours: "Setup tours",
  tech_news: "Tech news",
  software_productivity: "Software & productivity",
  lets_play: "Let's plays",
  game_reviews: "Game reviews",
  esports_competitive: "Esports & competitive",
  gaming_news: "Gaming news",
  gaming_hardware: "Gaming hardware",
  daily_vlogs: "Daily vlogs",
  routines: "Routines",
  fashion_style: "Fashion & style",
  grooming_beauty: "Grooming & beauty",
  home_decor: "Home & decor",
  travel: "Travel",
  explainers: "Explainers",
  study_tips: "Study tips",
  career_advice: "Career advice",
  language_learning: "Language learning",
  personal_finance: "Personal finance",
};

export const CONTENT_FORMATS = [
  "tutorial",
  "review",
  "comparison",
  "vlog",
  "listicle",
  "entertainment",
  "educational",
  "short",
  "livestream",
] as const;
export type ContentFormat = (typeof CONTENT_FORMATS)[number];

export const COMMERCIAL_INTENTS = ["transactional", "commercial_investigation", "informational", "entertainment"] as const;
export type CommercialIntent = (typeof COMMERCIAL_INTENTS)[number];

export const COMMERCIAL_INTENT_LABELS: Record<CommercialIntent, string> = {
  transactional: "Transactional (ready to buy)",
  commercial_investigation: "Commercial investigation (comparing products)",
  informational: "Informational (learning)",
  entertainment: "Entertainment",
};

export const PLATFORMS = ["youtube", "tiktok", "instagram", "twitch", "podcast", "other"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLACEMENTS = ["dedicated", "integration", "mention", "description_link", "pinned_comment", "short"] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const PLACEMENT_LABELS: Record<Placement, string> = {
  dedicated: "Dedicated video",
  integration: "Mid-roll integration (60–90s)",
  mention: "Short mention",
  description_link: "Description link only",
  pinned_comment: "Pinned comment",
  short: "Short-form video",
};

/** Which content niches are naturally adjacent to which product verticals (for cohort selection, NOT conversion rates). */
export const NICHE_VERTICAL_AFFINITY: Record<ContentNiche, string[]> = {
  fitness: ["supplements", "fitness_equipment", "activewear", "wellness_apps", "functional_beverages", "meal_kits", "sleep"],
  nutrition: ["supplements", "meal_kits", "functional_beverages", "wellness_apps"],
  technology: ["vpn_security", "productivity_saas", "audio", "computing_accessories", "mobile_accessories", "cameras_creator_gear", "smart_home", "password_managers", "cloud_storage", "ai_tools", "website_builders"],
  gaming: ["mobile_games", "pc_console_games", "gaming_peripherals", "streaming_services", "vpn_security", "audio"],
  lifestyle: ["grooming", "fragrance", "skincare", "apparel", "home_goods", "subscription_boxes", "travel", "meal_kits", "sleep"],
  education: ["online_courses", "language_learning", "coding_education", "books", "career_services", "productivity_saas", "personal_finance"],
};
