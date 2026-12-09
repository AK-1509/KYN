/**
 * Outreach compliance checks (spec §17.5–17.6). These are guidance, not legal advice.
 */

const DECEPTIVE_SUBJECT = [/^\s*re:/i, /^\s*fwd?:/i, /\burgent\b/i, /\bfinal notice\b/i, /\byou('ve)? won\b/i, /\binvoice\b/i, /\bpayment (due|received)\b/i];

export interface ComplianceIssue {
  level: "error" | "warning";
  message: string;
}

export function checkMessage(input: { subject: string; body: string; isReply: boolean; optedOut: boolean; followUpsSent: number; creatorInitiated?: boolean }): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  if (input.optedOut) issues.push({ level: "error", message: "This brand asked not to be contacted. Respect the opt-out." });
  if (!input.subject.trim()) issues.push({ level: "error", message: "Add a subject line." });
  if (!input.isReply) {
    for (const re of DECEPTIVE_SUBJECT)
      if (re.test(input.subject)) {
        issues.push({ level: "warning", message: "The subject line could mislead the recipient (e.g. a fake “Re:” or false urgency). Use an accurate subject." });
        break;
      }
  }
  if (input.followUpsSent >= 2 && !input.creatorInitiated)
    issues.push({ level: "warning", message: "You've already sent two follow-ups without a reply. KYN suggests stopping here unless you choose to continue." });
  if (/\b(guarantee[ds]?|guaranteed results)\b/i.test(input.body) && !/not a guarantee/i.test(input.body))
    issues.push({ level: "warning", message: "Avoid promising guaranteed results. Label any projection as an estimate." });
  if (!/no thanks|unsubscribe|not hear from me|opt out/i.test(input.body))
    issues.push({ level: "warning", message: "Consider telling the recipient how to opt out of further messages." });
  return issues;
}

export const COMPLIANCE_GUIDANCE = [
  "Send each message yourself, and only to published business contacts or official application forms.",
  "Use accurate subject lines. Don't use a fake “Re:” or “Fwd:”, and don't invent urgency.",
  "Identify yourself and your channel clearly, and include a way to reach you.",
  "Honor opt-out requests right away, and stop after two unanswered follow-ups.",
  "If you include projected results, label them as estimates. Never present them as past performance.",
  "Commercial email laws (e.g. US CAN-SPAM, Canada CASL, UK/EU PECR and GDPR) may apply depending on where you and the recipient are. This is guidance, not legal advice.",
];
