/**
 * Curated keyword lexicon for the hierarchical content taxonomy. Terms are lower-case;
 * multi-word phrases are matched as n-grams. Weights express how diagnostic a term is.
 */

export type Lexicon = Record<string, Array<[term: string, weight: number]>>;

export const TOPIC_LEXICON: Lexicon = {
  // fitness
  workout_tutorials: [["workout", 2], ["routine", 1], ["split", 2], ["exercise", 1.5], ["reps", 2], ["sets", 1], ["push day", 3], ["leg day", 3], ["pull day", 3], ["hypertrophy", 2.5], ["follow along", 2.5], ["home workout", 3], ["full body", 2], ["abs", 1.5], ["form", 1]],
  fitness_education: [["muscle", 1.5], ["science", 2], ["progressive overload", 3], ["lifting", 2], ["strength", 1.5], ["learned", 1], ["mistakes", 1.5], ["how to build", 2], ["gains", 1.5], ["recovery", 1.5], ["bodybuilding", 2], ["training", 1.5]],
  equipment_comparisons: [["dumbbells", 2.5], ["home gym", 3], ["treadmill", 3], ["rack", 2], ["barbell", 2], ["vs", 1.5], ["best gym", 2.5], ["equipment", 3], ["bench", 1.5], ["kettlebell", 2]],
  fitness_entertainment: [["challenge", 2], ["prank", 3], ["reacting", 2.5], ["funny", 2], ["gym fails", 3], ["try", 1], ["for 30 days", 2.5], ["24 hours", 2]],
  transformation_vlogs: [["transformation", 3], ["year of lifting", 3], ["before and after", 3], ["bulk", 2], ["cut", 1.5], ["lost", 1], ["journey", 1.5], ["weeks", 0.5]],
  // nutrition
  nutrition_education: [["nutrition", 2.5], ["protein", 2], ["calories", 2.5], ["macros", 3], ["diet", 2], ["healthy", 1], ["fat loss", 2.5], ["on a budget", 1.5], ["carbs", 2]],
  supplement_reviews: [["supplements", 3], ["supplement", 3], ["creatine", 3], ["pre workout", 3], ["pre-workout", 3], ["protein powder", 3], ["vitamins", 2.5], ["greens", 2], ["actually use", 2], ["worth it", 1.5]],
  meal_prep_recipes: [["meal prep", 3], ["recipe", 2.5], ["recipes", 2.5], ["cook", 2], ["cooking", 2], ["breakfast", 1.5], ["high protein", 2], ["meals", 1.5]],
  what_i_eat: [["what i eat", 3.5], ["in a day", 2], ["full day of eating", 3.5], ["grocery haul", 3]],
  // technology
  tech_reviews: [["review", 2], ["unboxing", 3], ["iphone", 2.5], ["android", 2], ["laptop", 2.5], ["headphones", 2.5], ["earbuds", 2.5], ["camera", 1.5], ["tested", 1.5], ["worth buying", 2], ["specs", 2]],
  tutorials_howto: [["how to", 2], ["tutorial", 3], ["step by step", 2.5], ["guide", 1.5], ["setup", 1.5], ["fix", 1.5], ["beginners", 1.5], ["install", 2]],
  setup_tours: [["setup tour", 3.5], ["desk setup", 3.5], ["battlestation", 3], ["workspace", 2], ["room tour", 2.5], ["studio tour", 3]],
  tech_news: [["news", 2], ["announced", 2.5], ["leak", 2.5], ["launch", 1.5], ["event", 1], ["update", 1]],
  software_productivity: [["productivity", 3], ["notion", 2.5], ["apps", 1.5], ["software", 2], ["workflow", 2.5], ["ai", 1.5], ["chatgpt", 2], ["tools", 1.5], ["automation", 2.5], ["vpn", 2.5]],
  // gaming
  lets_play: [["gameplay", 3], ["let's play", 3.5], ["lets play", 3.5], ["playthrough", 3], ["part 1", 2], ["episode", 1], ["walkthrough", 2.5], ["minecraft", 2.5], ["fortnite", 2.5]],
  game_reviews: [["game review", 3.5], ["is it worth", 2], ["first impressions", 2.5], ["tier list", 2.5], ["ranking every", 2.5]],
  esports_competitive: [["ranked", 2.5], ["tournament", 3], ["esports", 3.5], ["pro", 1], ["valorant", 2.5], ["league of legends", 2.5], ["cs2", 2.5], ["climb", 1.5]],
  gaming_news: [["patch notes", 3], ["trailer", 2.5], ["release date", 2.5], ["leaked", 2]],
  gaming_hardware: [["gaming pc", 3.5], ["pc build", 3.5], ["gpu", 3], ["rtx", 3], ["gaming mouse", 3], ["keyboard", 2], ["monitor", 2], ["controller", 2], ["headset", 2]],
  // lifestyle
  daily_vlogs: [["vlog", 3], ["day in the life", 3.5], ["week in my life", 3.5], ["spend the day", 2.5], ["weekend", 1.5]],
  routines: [["morning routine", 3.5], ["night routine", 3.5], ["routine", 2], ["habits", 2], ["productive", 1.5], ["5am", 2.5]],
  fashion_style: [["outfit", 3], ["outfits", 3], ["style", 2], ["fashion", 3], ["haul", 2], ["wardrobe", 2.5], ["sneakers", 2], ["clothes", 2.5]],
  grooming_beauty: [["skincare", 3.5], ["grooming", 3.5], ["haircut", 3], ["beard", 3], ["fragrance", 3], ["cologne", 3], ["perfume", 3], ["hygiene", 2.5], ["shave", 3]],
  home_decor: [["apartment", 2.5], ["room makeover", 3.5], ["decor", 3], ["home", 1], ["organization", 2], ["moving", 1.5]],
  travel: [["travel", 3], ["trip", 2.5], ["vacation", 2.5], ["flight", 2], ["hotel", 2], ["visiting", 1.5], ["tokyo", 1.5], ["japan", 1.5]],
  // education
  explainers: [["explained", 3], ["why", 1], ["history of", 2.5], ["how does", 2], ["what is", 1.5], ["the truth about", 2], ["science of", 2.5], ["documentary", 2.5]],
  study_tips: [["study", 3], ["studying", 3], ["exam", 2.5], ["student", 2], ["college", 2], ["university", 2], ["notes", 1.5], ["learn faster", 3]],
  career_advice: [["career", 3], ["job", 2], ["interview", 2.5], ["resume", 3], ["salary", 2.5], ["side hustle", 2.5], ["business", 1.5], ["entrepreneur", 2.5]],
  language_learning: [["learn spanish", 3.5], ["learn japanese", 3.5], ["language", 2.5], ["fluent", 3], ["vocabulary", 2.5], ["grammar", 2.5]],
  personal_finance: [["money", 2], ["investing", 3], ["budget", 2], ["budgeting", 3], ["saving", 2], ["stocks", 2.5], ["debt", 2.5], ["credit card", 2.5], ["finance", 2.5]],
};

export const TOPIC_TO_NICHE: Record<string, string> = {
  workout_tutorials: "fitness",
  fitness_education: "fitness",
  equipment_comparisons: "fitness",
  fitness_entertainment: "fitness",
  transformation_vlogs: "fitness",
  nutrition_education: "nutrition",
  supplement_reviews: "nutrition",
  meal_prep_recipes: "nutrition",
  what_i_eat: "nutrition",
  tech_reviews: "technology",
  tutorials_howto: "technology",
  setup_tours: "technology",
  tech_news: "technology",
  software_productivity: "technology",
  lets_play: "gaming",
  game_reviews: "gaming",
  esports_competitive: "gaming",
  gaming_news: "gaming",
  gaming_hardware: "gaming",
  daily_vlogs: "lifestyle",
  routines: "lifestyle",
  fashion_style: "lifestyle",
  grooming_beauty: "lifestyle",
  home_decor: "lifestyle",
  travel: "lifestyle",
  explainers: "education",
  study_tips: "education",
  career_advice: "education",
  language_learning: "education",
  personal_finance: "education",
};

/** Product vertical cues (what products the content naturally features). */
export const VERTICAL_LEXICON: Lexicon = {
  supplements: [["supplement", 3], ["supplements", 3], ["creatine", 3], ["protein powder", 3], ["pre workout", 3], ["vitamins", 2.5], ["greens", 2]],
  meal_kits: [["meal prep", 2], ["meals", 1.5], ["what i eat", 2], ["cooking", 1.5], ["recipe", 1.5], ["on a budget", 1]],
  fitness_equipment: [["dumbbells", 3], ["home gym", 3], ["equipment", 2.5], ["rack", 2], ["treadmill", 3], ["workout split", 1]],
  activewear: [["gym outfit", 3], ["leggings", 3], ["shorts", 1.5], ["gym clothes", 3], ["outfit", 1.5]],
  wellness_apps: [["sleep", 2], ["recovery", 2], ["tracking", 2], ["habits", 1.5], ["meditation", 3], ["wearable", 3]],
  functional_beverages: [["coffee", 2.5], ["energy", 1.5], ["morning routine", 2], ["hydration", 3], ["electrolytes", 3], ["mushroom coffee", 3.5]],
  sleep: [["sleep", 3], ["mattress", 3], ["night routine", 2]],
  vpn_security: [["vpn", 3.5], ["privacy", 2.5], ["security", 2], ["streaming", 1], ["hackers", 2]],
  productivity_saas: [["productivity", 3], ["notion", 3], ["workflow", 2.5], ["apps", 1.5], ["task", 1.5]],
  website_builders: [["website", 3], ["portfolio", 2], ["online store", 3], ["domain", 2.5]],
  password_managers: [["password", 3.5], ["passwords", 3.5]],
  personal_finance: [["budget", 2], ["investing", 3], ["money", 1.5], ["subscriptions", 2]],
  creator_tools: [["editing", 2.5], ["thumbnail", 2.5], ["youtube channel", 2], ["music for videos", 3], ["premiere", 2.5]],
  cloud_storage: [["backup", 3], ["storage", 2.5], ["cloud", 2]],
  ai_tools: [["ai", 2], ["chatgpt", 3], ["artificial intelligence", 3]],
  mobile_games: [["mobile game", 3.5], ["mobile", 1.5], ["rpg", 2], ["gacha", 3]],
  pc_console_games: [["gameplay", 2], ["playthrough", 2], ["ps5", 3], ["xbox", 3], ["steam", 2.5]],
  streaming_services: [["movie", 2], ["series", 1.5], ["anime", 2.5], ["netflix", 2.5], ["watch", 1]],
  gaming_peripherals: [["gaming mouse", 3.5], ["keyboard", 2.5], ["headset", 2.5], ["controller", 2.5], ["setup", 1.5]],
  audiobooks_media: [["books", 2], ["audiobook", 3.5], ["reading", 2], ["podcast", 2]],
  audio: [["headphones", 3.5], ["earbuds", 3.5], ["speaker", 3], ["audio", 2.5], ["music", 1.5], ["running", 1]],
  smart_home: [["smart home", 3.5], ["lights", 2], ["alexa", 3], ["led", 2]],
  computing_accessories: [["desk setup", 3], ["monitor", 2.5], ["keyboard", 2.5], ["laptop", 2], ["mouse", 2]],
  mobile_accessories: [["phone case", 3.5], ["charger", 3], ["iphone", 2], ["magsafe", 3]],
  cameras_creator_gear: [["camera", 3], ["lens", 2.5], ["microphone", 3], ["filming", 2.5], ["vlog setup", 3]],
  grooming: [["grooming", 3.5], ["shave", 3], ["beard", 3], ["haircut", 2.5], ["hygiene", 3], ["trimmer", 3]],
  fragrance: [["fragrance", 3.5], ["cologne", 3.5], ["perfume", 3.5], ["smell good", 3]],
  skincare: [["skincare", 3.5], ["skin", 2.5], ["acne", 3], ["moisturizer", 3], ["spf", 2.5]],
  apparel: [["outfit", 2.5], ["clothes", 2.5], ["style", 1.5], ["fashion", 2.5], ["haul", 2]],
  home_goods: [["apartment", 2], ["room", 1], ["sheets", 2.5], ["kitchen", 2], ["decor", 2]],
  subscription_boxes: [["subscription box", 3.5], ["unboxing", 1.5], ["monthly box", 3]],
  travel: [["travel", 3], ["trip", 2.5], ["flight", 2], ["hotel", 2.5], ["packing", 2.5]],
  online_courses: [["learn", 1.5], ["course", 3], ["skill", 2], ["class", 1.5], ["learned", 1]],
  language_learning: [["language", 3], ["fluent", 3], ["spanish", 2.5], ["japanese", 2.5]],
  coding_education: [["coding", 3.5], ["programming", 3.5], ["python", 3], ["javascript", 3], ["developer", 2.5]],
  books: [["books", 3], ["book", 2.5], ["reading", 2.5], ["summary", 2]],
  career_services: [["resume", 3.5], ["job", 2], ["interview", 2.5], ["career", 2.5]],
};

export const FORMAT_LEXICON: Lexicon = {
  tutorial: [["how to", 3], ["tutorial", 3.5], ["guide", 2.5], ["step by step", 3], ["follow along", 3], ["routine", 1], ["split", 1.5]],
  review: [["review", 3.5], ["honest", 2], ["worth it", 2.5], ["tested", 2.5], ["actually use", 2.5], ["unboxing", 2.5]],
  comparison: [["vs", 3.5], ["versus", 3.5], ["compared", 3], ["best", 1.5], ["ranking", 2.5], ["tier list", 3]],
  vlog: [["vlog", 3.5], ["day in the life", 3.5], ["what i eat in a day", 3], ["my morning", 2.5], ["week in my life", 3.5], ["my current", 1.5]],
  listicle: [["things", 1.5], ["tips", 2], ["mistakes", 2], ["reasons", 2], ["everything i learned", 2.5]],
  entertainment: [["challenge", 3], ["prank", 3.5], ["funny", 3], ["reacting", 3], ["reaction", 3], ["fails", 3]],
  educational: [["explained", 3.5], ["science", 2.5], ["learned", 2], ["truth about", 2.5], ["why", 1], ["building muscle", 1.5], ["on a budget", 1]],
  short: [["#shorts", 4], ["shorts", 2.5]],
  livestream: [["live", 2], ["stream", 2.5], ["livestream", 3.5]],
};

export const INTENT_LEXICON: Lexicon = {
  transactional: [["discount", 3], ["code", 1.5], ["deal", 2.5], ["sale", 2], ["buy", 2.5], ["link in description", 2], ["coupon", 3.5], ["haul", 2]],
  commercial_investigation: [["review", 3], ["vs", 2.5], ["best", 2.5], ["worth it", 3], ["actually use", 3], ["comparison", 3], ["budget", 1.5], ["supplements i", 2.5], ["tested", 2]],
  informational: [["how to", 2.5], ["explained", 3], ["learned", 2.5], ["guide", 2], ["tips", 2], ["science", 2], ["building", 1]],
  entertainment: [["challenge", 3], ["prank", 3], ["funny", 3], ["vlog", 2], ["reacting", 3], ["day in the life", 2], ["morning routine", 1]],
};

export const PLACEMENT_CUES: Array<[RegExp, string]> = [
  [/\b(sponsored by|thanks to .{1,40} for sponsoring|today'?s sponsor|in partnership with|#ad\b|paid partnership)/i, "integration"],
  [/\b(use (my )?code|promo code|discount code|coupon code)\b/i, "promo_code"],
  [/\b(link in (the )?description|links below|affiliate link)/i, "description_link"],
];

export const OFFER_CUES: Array<[RegExp, string]> = [
  [/\b(\d{1,2}% off|percent off|discount)\b/i, "discount"],
  [/\bfree trial\b/i, "free_trial"],
  [/\bfree (gift|shipping|month)\b/i, "free_gift"],
  [/\b(use (my )?code|promo code|coupon)\b/i, "promo_code"],
];

export const MARKET_CUES: Array<[RegExp, string]> = [
  [/\b(us|usa|united states|america)\b/i, "US"],
  [/\b(uk|united kingdom|britain)\b/i, "GB"],
  [/\bcanada\b/i, "CA"],
  [/\baustralia\b/i, "AU"],
  [/\bindia\b/i, "IN"],
  [/\bgermany\b/i, "DE"],
];
