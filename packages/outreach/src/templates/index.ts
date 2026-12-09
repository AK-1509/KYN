/**
 * Structured outreach templates (spec §17.4). Drafts are always editable and require explicit
 * creator review and sending. Projections are included only when the creator opts in, and are
 * always labeled as estimates. Nothing is invented: missing facts are left as bracketed prompts.
 */
import { formatCompact, formatMoney, TOPIC_LABELS, type TemplateKind } from "@kyn/shared";

export interface DraftContext {
  creatorName: string;
  channelName: string;
  platform: string;
  channelUrl?: string | null;
  /** Only verified or creator-confirmed subscriber counts. */
  subscribers?: number | null;
  medianViews?: number | null;
  niche: string;
  topTopics?: string[];
  exampleVideos?: Array<{ title: string; views?: number | null }>;
  topGeographies?: Array<{ code: string; share: number }>;
  brandName: string;
  productName?: string | null;
  partnershipType: "affiliate" | "sponsorship" | "hybrid" | "ambassador";
  conceptNote?: string | null;
  /** Actual historical outcomes, only from recorded campaigns. */
  historicalResults?: Array<{ sponsor: string; approved: number | null; clicks: number | null }>;
  /** Projections included only if includeProjections === true. */
  includeProjections?: boolean;
  projection?: { approved: number | null; eventLabel: string; hits: number | null } | null;
  proposedFeeMinor?: number | null;
  currency?: string;
  previousSubject?: string | null;
  agreedTerms?: string | null;
}

export interface Draft {
  subject: string;
  body: string;
  warnings: string[];
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

function audienceLine(c: DraftContext): string {
  const parts: string[] = [];
  if (c.subscribers != null) parts.push(`${formatCompact(c.subscribers)} subscribers`);
  if (c.medianViews != null) parts.push(`a median of ${formatCompact(c.medianViews)} views per video`);
  const geo = (c.topGeographies ?? []).filter((g) => g.share > 0.05).slice(0, 3);
  const geoText = geo.length ? `, with most viewers in ${geo.map((g) => `${g.code} (${pct(g.share)})`).join(", ")}` : "";
  return parts.length ? `${c.channelName} reaches ${parts.join(" and ")}${geoText}.` : `${c.channelName} is a ${c.platform} channel focused on ${c.niche}${geoText}.`;
}

function examples(c: DraftContext): string {
  const ex = (c.exampleVideos ?? []).slice(0, 3);
  if (!ex.length) return "";
  return `\n\nA few recent videos that fit ${c.brandName}:\n${ex.map((v) => `• ${v.title}${v.views != null ? ` (${formatCompact(v.views)} views)` : ""}`).join("\n")}`;
}

function results(c: DraftContext): string {
  const r = (c.historicalResults ?? []).filter((h) => h.approved != null);
  if (!r.length) return "";
  return `\n\nRecent partnership results (from my own campaign tracking):\n${r
    .slice(0, 3)
    .map((h) => `• ${h.sponsor}: ${h.approved} approved conversions${h.clicks != null ? ` from ${h.clicks.toLocaleString("en-US")} clicks` : ""}`)
    .join("\n")}`;
}

function projection(c: DraftContext): string {
  if (!c.includeProjections || !c.projection || c.projection.approved == null) return "";
  return `\n\nFor planning purposes, my own estimate (not a guarantee) is roughly ${Math.round(c.projection.approved)} ${c.projection.eventLabel} from one integration${
    c.projection.hits ? ` reaching about ${formatCompact(c.projection.hits)} viewers` : ""
  }, based on my channel's typical performance and public industry benchmarks.`;
}

function signoff(c: DraftContext): string {
  return `\n\nBest,\n${c.creatorName}\n${c.channelName}${c.channelUrl ? ` · ${c.channelUrl}` : ""}\n\nIf you'd prefer not to hear from me again, just reply "no thanks" and I won't follow up.`;
}

function topicText(c: DraftContext): string {
  const t = (c.topTopics ?? []).map((x) => TOPIC_LABELS[x] ?? x.replace(/_/g, " ")).slice(0, 3);
  return t.length ? t.join(", ").toLowerCase() : c.niche;
}

export function generateDraft(kind: TemplateKind, c: DraftContext): Draft {
  const warnings: string[] = [];
  if (c.subscribers == null) warnings.push("Subscriber count is not confirmed, so it was left out.");
  if (c.includeProjections) warnings.push("This draft includes projected results. Keep the estimate label and check the number before you send.");
  const product = c.productName ?? c.brandName;
  const concept = c.conceptNote?.trim() ? `\n\nIdea: ${c.conceptNote.trim()}` : "";

  switch (kind) {
    case "initial_inquiry":
      return {
        subject: `Partnership inquiry: ${c.channelName} × ${c.brandName}`,
        body: `Hi ${c.brandName} partnerships team,\n\nI'm ${c.creatorName}, the creator behind ${c.channelName}, where I make videos about ${topicText(c)}. ${audienceLine(c)}\n\nMy audience regularly asks about products like ${product}, and I'd like to explore a ${c.partnershipType} partnership that fits naturally into my content.${concept}${examples(c)}${results(c)}${projection(c)}\n\nWould you be open to a short conversation, or could you point me to the right person?${signoff(c)}`,
        warnings,
      };
    case "affiliate_application":
      return {
        subject: `Affiliate application: ${c.channelName}`,
        body: `Hello,\n\nI'm applying to the ${c.brandName} affiliate program for ${c.channelName}.\n\nChannel: ${c.channelUrl ?? "[channel URL]"}\nPlatform: ${c.platform}\nContent focus: ${topicText(c)}\n${audienceLine(c)}\n\nPromotion plan: I plan to feature ${product} in relevant videos with a clear #ad disclosure, a tracked link in the description and a mention in the video itself.${concept}${results(c)}\n\nThanks for considering my application.${signoff(c)}`,
        warnings,
      };
    case "follow_up_1":
      return {
        subject: c.previousSubject ? `Re: ${c.previousSubject.replace(/^Re:\s*/i, "")}` : `Following up: ${c.channelName} × ${c.brandName}`,
        body: `Hi again,\n\nI wanted to follow up on my note about a possible partnership between ${c.channelName} and ${c.brandName}. I'm still keen to explore it. If now isn't the right time, no problem at all.${projection(c)}${signoff(c)}`,
        warnings,
      };
    case "follow_up_2":
      return {
        subject: c.previousSubject ? `Re: ${c.previousSubject.replace(/^Re:\s*/i, "")}` : `Last follow-up: ${c.channelName} × ${c.brandName}`,
        body: `Hi,\n\nThis is my last follow-up about partnering with ${c.brandName}. I won't keep messaging, but my door is open if this becomes a fit later on.\n\nThanks for your time.${signoff(c)}`,
        warnings,
      };
    case "sponsorship_proposal": {
      const fee = c.proposedFeeMinor != null ? formatMoney(c.proposedFeeMinor, c.currency ?? "USD") : "[proposed fee]";
      return {
        subject: `Sponsorship proposal: ${product} on ${c.channelName}`,
        body: `Hi ${c.brandName} team,\n\nThanks for the conversation so far. Here's a proposal:\n\nDeliverable: one 60–90 second integration in a ${c.niche} video, with a tracked link in the description and a pinned comment.\nAudience: ${audienceLine(c)}\nProposed compensation: ${fee}${c.partnershipType === "hybrid" ? " guaranteed, plus the standard affiliate commission on tracked sales" : ""}.\nTimeline: [publish date]\nDisclosure: clearly labeled as a paid partnership, following FTC and platform rules.${concept}${results(c)}${projection(c)}\n\nHappy to adjust the format to fit your goals.${signoff(c)}`,
        warnings,
      };
    }
    case "negotiation_response":
      return {
        subject: c.previousSubject ? `Re: ${c.previousSubject.replace(/^Re:\s*/i, "")}` : `Re: Partnership terms`,
        body: `Hi,\n\nThanks for sending over the terms. Based on my channel's typical reach and the work involved, I'd like to suggest ${
          c.proposedFeeMinor != null ? formatMoney(c.proposedFeeMinor, c.currency ?? "USD") : "[counter-offer]"
        }${c.partnershipType === "hybrid" ? " plus the affiliate commission" : ""}. I'm flexible on deliverables and timing if that helps.${projection(c)}\n\nLet me know what works for you.${signoff(c)}`,
        warnings,
      };
    case "partnership_renewal":
      return {
        subject: `Renewing our partnership: ${c.channelName} × ${c.brandName}`,
        body: `Hi ${c.brandName} team,\n\nThanks again for our recent campaign.${results(c)}\n\nI'd love to run another round. ${c.agreedTerms ? `Last time we agreed: ${c.agreedTerms}. ` : ""}Are you open to discussing a renewal?${concept}${signoff(c)}`,
        warnings,
      };
  }
}

/** Builds a mailto: compose link. Opening it never counts as "sent". */
export function mailtoLink(to: string | null | undefined, subject: string, body: string): string {
  const q = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `mailto:${to ? encodeURIComponent(to).replace(/%40/g, "@") : ""}?${q}`;
}

export function gmailComposeLink(to: string | null | undefined, subject: string, body: string): string {
  return `https://mail.google.com/mail/?view=cm&fs=1${to ? `&to=${encodeURIComponent(to)}` : ""}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
