import { describe, expect, it } from "vitest";
import { checkMessage, generateDraft, mailtoLink, nextFollowUp } from "../src";
import { TEMPLATE_KINDS } from "@kyn/shared";

const ctx = {
  creatorName: "Sam",
  channelName: "SamLifts",
  platform: "youtube",
  subscribers: null,
  medianViews: 42000,
  niche: "fitness",
  brandName: "Acme",
  partnershipType: "affiliate" as const,
};

describe("outreach templates", () => {
  it("generates every template kind without inventing facts", () => {
    for (const k of TEMPLATE_KINDS) {
      const d = generateDraft(k, ctx);
      expect(d.subject.length).toBeGreaterThan(5);
      expect(d.body).toContain("Sam");
      expect(d.body).not.toMatch(/subscribers/); // unconfirmed subscriber count omitted
    }
  });
  it("only includes projections when approved, and labels them as estimates", () => {
    const withP = generateDraft("initial_inquiry", { ...ctx, includeProjections: true, projection: { approved: 42.4, eventLabel: "approved sales", hits: 40000 } });
    expect(withP.body).toMatch(/estimate \(not a guarantee\)/);
    const without = generateDraft("initial_inquiry", { ...ctx, includeProjections: false, projection: { approved: 42, eventLabel: "approved sales", hits: 40000 } });
    expect(without.body).not.toMatch(/estimate/);
  });
  it("builds mailto links", () => {
    expect(mailtoLink("partners@acme.com", "Hi there", "Line1\nLine2")).toBe("mailto:partners@acme.com?subject=Hi%20there&body=Line1%0ALine2");
  });
});

describe("follow-up policy", () => {
  it("5 then 7 business days, then stops", () => {
    expect(nextFollowUp({ followUpsSent: 0, lastContactedAt: "2026-12-01T09:00:00Z", optedOut: false, replied: false })).toEqual({ kind: "follow_up_1", dueDate: "2026-12-08" });
    expect(nextFollowUp({ followUpsSent: 1, lastContactedAt: "2026-12-08T09:00:00Z", optedOut: false, replied: false })).toEqual({ kind: "follow_up_2", dueDate: "2026-12-17" });
    expect(nextFollowUp({ followUpsSent: 2, lastContactedAt: "2026-12-17T09:00:00Z", optedOut: false, replied: false })).toBeNull();
    expect(nextFollowUp({ followUpsSent: 0, lastContactedAt: "2026-12-01", optedOut: true, replied: false })).toBeNull();
  });
  it("flags deceptive subjects and opt-outs", () => {
    expect(checkMessage({ subject: "Re: our deal", body: "no thanks", isReply: false, optedOut: false, followUpsSent: 0 }).some((i) => i.level === "warning")).toBe(true);
    expect(checkMessage({ subject: "Hello", body: "x", isReply: false, optedOut: true, followUpsSent: 0 })[0]!.level).toBe("error");
  });
});
