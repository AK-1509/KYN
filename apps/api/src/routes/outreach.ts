import { and, asc, desc, eq} from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  closeSchema,
  confirmSentSchema,
  draftRequestSchema,
  followUpSchema,
  isoDate,
  messageCreateSchema,
  noteCreateSchema,
  opportunityCreateSchema,
  opportunityPatchSchema,
  taskPatchSchema,
  CONVERSION_FAMILY_LABELS,
  type PipelineStage,
} from "@kyn/shared";
import { checkMessage, COMPLIANCE_GUIDANCE, generateDraft, gmailComposeLink, mailtoLink, nextFollowUp } from "@kyn/outreach";
import type { Forecast } from "@kyn/intelligence";
import type { AppEnv } from "../context";
import { schema, inIds } from "../db";
import { ApiError, body, notFound } from "../middleware/errors";
import { newId } from "../services/crypto";
import { forecastFor, getOwnedSnapshot, saveSnapshot } from "../services/forecasts";
import { getOwnedCreator, getVisibleSponsor, loadContacts, loadLatestAudience, loadSponsorBundle } from "../services/workspace";

export const outreachRoutes = new Hono<AppEnv>();

type Ctx = { var: AppEnv["Variables"] };
const today = (c: Ctx) => isoDate(c.var.config.now?.() ?? new Date());
const nowIso = (c: Ctx) => (c.var.config.now?.() ?? new Date()).toISOString();

async function ownedOpportunity(c: Ctx, id: string) {
  const row = await c.var.db.select().from(schema.outreachOpportunities).where(and(eq(schema.outreachOpportunities.id, id), eq(schema.outreachOpportunities.userId, c.var.user!.id))).get();
  if (!row) throw notFound("Opportunity");
  return row;
}

async function touch(c: Ctx, id: string, set: Partial<typeof schema.outreachOpportunities.$inferInsert>) {
  await c.var.db.update(schema.outreachOpportunities).set({ ...set, updatedAt: nowIso(c) }).where(eq(schema.outreachOpportunities.id, id));
}

outreachRoutes.get("/outreach/opportunities", async (c) => {
  const db = c.var.db;
  const userId = c.var.user!.id;
  const creatorId = c.req.query("creatorId");
  const conds = [eq(schema.outreachOpportunities.userId, userId)];
  if (creatorId) conds.push(eq(schema.outreachOpportunities.creatorId, creatorId));
  const opps = await db.select().from(schema.outreachOpportunities).where(and(...conds)).orderBy(desc(schema.outreachOpportunities.updatedAt)).all();
  const ids = opps.map((o) => o.id);
  const sponsors = opps.length ? await db.select().from(schema.sponsors).where(inIds(schema.sponsors.id, [...new Set(opps.map((o) => o.sponsorId))])).all() : [];
  const tasks = ids.length ? await db.select().from(schema.outreachTasks).where(and(inIds(schema.outreachTasks.opportunityId, ids), eq(schema.outreachTasks.status, "open"))).orderBy(asc(schema.outreachTasks.dueDate)).all() : [];
  const forecastIds = opps.map((o) => o.forecastId).filter((x): x is string => !!x);
  const snaps = forecastIds.length
    ? await db
        .select({ id: schema.forecastSnapshots.id, expectedApproved: schema.forecastSnapshots.expectedApproved, netEarningsMinor: schema.forecastSnapshots.netEarningsMinor, currency: schema.forecastSnapshots.currency, family: schema.forecastSnapshots.family, status: schema.forecastSnapshots.status })
        .from(schema.forecastSnapshots)
        .where(inIds(schema.forecastSnapshots.id, forecastIds))
        .all()
    : [];
  return c.json({
    opportunities: opps.map((o) => {
      const s = sponsors.find((x) => x.id === o.sponsorId);
      const next = tasks.find((t) => t.opportunityId === o.id);
      return {
        ...o,
        brandName: s?.brandName ?? "Unknown",
        isFictional: s?.isFictional ?? false,
        industry: s?.industry ?? null,
        productVerticals: s?.productVerticals ?? [],
        nextTask: next ?? null,
        forecast: snaps.find((f) => f.id === o.forecastId) ?? null,
      };
    }),
  });
});

outreachRoutes.post("/outreach/opportunities", async (c) => {
  const b = await body(c, opportunityCreateSchema.extend({ creatorId: z.string() }));
  const db = c.var.db;
  const userId = c.var.user!.id;
  const creator = await getOwnedCreator(db, userId, b.creatorId);
  await getVisibleSponsor(db, userId, b.sponsorId);
  // Prevent duplicate outreach to the same sponsor.
  const existing = await db.select().from(schema.outreachOpportunities).where(and(eq(schema.outreachOpportunities.creatorId, creator.id), eq(schema.outreachOpportunities.sponsorId, b.sponsorId))).get();
  if (existing) return c.json({ opportunity: existing, existed: true });
  let forecastId = b.forecastId ?? null;
  if (forecastId) {
    if (!(await getOwnedSnapshot(db, userId, forecastId))) throw notFound("Forecast");
  } else {
    const hl = await db.select().from(schema.creatorHitlists).where(and(eq(schema.creatorHitlists.creatorId, creator.id), eq(schema.creatorHitlists.sponsorId, b.sponsorId))).get();
    forecastId = hl?.latestForecastId ?? null;
  }
  // Pre-fill the best published contact pathway with provenance.
  const contacts = await loadContacts(db, userId, [b.sponsorId]);
  const { programs } = await loadSponsorBundle(db, [b.sponsorId]);
  const email = contacts.find((x) => x.type === "partnership_email" || (x.type === "creator_provided" && x.value.includes("@")));
  const url = contacts.find((x) => !x.value.includes("@"))?.value ?? programs.find((p) => p.applicationUrl)?.applicationUrl ?? null;
  const top = contacts[0];
  const id = newId("op_");
  await db.insert(schema.outreachOpportunities).values({
    id,
    userId,
    creatorId: creator.id,
    sponsorId: b.sponsorId,
    programId: b.programId ?? null,
    stage: b.stage,
    forecastId,
    contactEmail: email?.value ?? null,
    contactUrl: url,
    contactProvenance: top ? `${top.type}${top.sourceUrl ? ` — ${top.sourceUrl}` : ""}` : url ? "official application page" : null,
    contactVerifiedAt: top?.verifiedAt ?? null,
  });
  const opp = await db.select().from(schema.outreachOpportunities).where(eq(schema.outreachOpportunities.id, id)).get();
  return c.json({ opportunity: opp }, 201);
});

outreachRoutes.get("/outreach/tasks", async (c) => {
  const db = c.var.db;
  const rows = await db
    .select({ t: schema.outreachTasks, o: schema.outreachOpportunities, s: schema.sponsors })
    .from(schema.outreachTasks)
    .innerJoin(schema.outreachOpportunities, eq(schema.outreachOpportunities.id, schema.outreachTasks.opportunityId))
    .innerJoin(schema.sponsors, eq(schema.sponsors.id, schema.outreachOpportunities.sponsorId))
    .where(
      and(
        eq(schema.outreachTasks.userId, c.var.user!.id),
        eq(schema.outreachTasks.status, c.req.query("status") ?? "open"),
        ...(c.req.query("creatorId") ? [eq(schema.outreachOpportunities.creatorId, c.req.query("creatorId")!)] : []),
      ),
    )
    .orderBy(asc(schema.outreachTasks.dueDate))
    .all();
  const t = today(c);
  return c.json({
    today: t,
    tasks: rows.map((r) => ({ ...r.t, brandName: r.s.brandName, stage: r.o.stage, bucket: r.t.dueDate < t ? "overdue" : r.t.dueDate === t ? "today" : "upcoming" })),
  });
});

outreachRoutes.patch("/outreach/tasks/:id", async (c) => {
  const b = await body(c, taskPatchSchema);
  const db = c.var.db;
  const task = await db.select().from(schema.outreachTasks).where(and(eq(schema.outreachTasks.id, c.req.param("id")), eq(schema.outreachTasks.userId, c.var.user!.id))).get();
  if (!task) throw notFound("Task");
  await db
    .update(schema.outreachTasks)
    .set({ ...(b.status ? { status: b.status, completedAt: b.status === "open" ? null : nowIso(c) } : {}), ...(b.dueDate ? { dueDate: b.dueDate.slice(0, 10) } : {}) })
    .where(eq(schema.outreachTasks.id, task.id));
  return c.json({ ok: true });
});

outreachRoutes.get("/outreach/:id", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const db = c.var.db;
  const [sponsor, messages, tasks, notes, contacts, programs, campaign] = await Promise.all([
    db.select().from(schema.sponsors).where(eq(schema.sponsors.id, opp.sponsorId)).get(),
    db.select().from(schema.outreachMessages).where(eq(schema.outreachMessages.opportunityId, opp.id)).orderBy(asc(schema.outreachMessages.createdAt)).all(),
    db.select().from(schema.outreachTasks).where(eq(schema.outreachTasks.opportunityId, opp.id)).orderBy(asc(schema.outreachTasks.dueDate)).all(),
    db.select().from(schema.outreachNotes).where(eq(schema.outreachNotes.opportunityId, opp.id)).orderBy(desc(schema.outreachNotes.createdAt)).all(),
    loadContacts(db, c.var.user!.id, [opp.sponsorId]),
    loadSponsorBundle(db, [opp.sponsorId]).then((b) => b.programs),
    db.select({ id: schema.campaigns.id }).from(schema.campaigns).where(eq(schema.campaigns.opportunityId, opp.id)).get(),
  ]);
  const forecast = opp.forecastId ? await getOwnedSnapshot(db, c.var.user!.id, opp.forecastId) : null;
  return c.json({ opportunity: opp, sponsor, messages, tasks, notes, contacts, programs, forecast, campaignId: campaign?.id ?? null, complianceGuidance: COMPLIANCE_GUIDANCE });
});

outreachRoutes.patch("/outreach/opportunities/:id", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, opportunityPatchSchema);
  const set: Partial<typeof schema.outreachOpportunities.$inferInsert> = { ...b };
  if (b.contactEmail !== undefined || b.contactUrl !== undefined) {
    set.contactProvenance = "creator_provided";
    set.contactVerifiedAt = nowIso(c);
  }
  if (b.forecastId) {
    if (!(await getOwnedSnapshot(c.var.db, c.var.user!.id, b.forecastId))) throw notFound("Forecast");
  }
  // Moving out of active outreach closes open follow-ups.
  if (b.stage && ["in_discussion", "negotiating", "secured", "campaign_active", "completed", "declined_closed"].includes(b.stage)) {
    await c.var.db.update(schema.outreachTasks).set({ status: "skipped", completedAt: nowIso(c) }).where(and(eq(schema.outreachTasks.opportunityId, opp.id), eq(schema.outreachTasks.status, "open")));
  }
  await touch(c, opp.id, set);
  return c.json({ opportunity: await ownedOpportunity(c, opp.id) });
});

outreachRoutes.post("/outreach/:id/generate-draft", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, draftRequestSchema);
  const db = c.var.db;
  const userId = c.var.user!.id;
  const creator = await getOwnedCreator(db, userId, opp.creatorId);
  const sponsor = await getVisibleSponsor(db, userId, opp.sponsorId);
  const [audience, videos, campaigns, prevMsg] = await Promise.all([
    loadLatestAudience(db, creator.id),
    db
      .select({ c: schema.contentRecords, k: schema.contentClassifications })
      .from(schema.contentRecords)
      .leftJoin(schema.contentClassifications, eq(schema.contentClassifications.contentId, schema.contentRecords.id))
      .where(eq(schema.contentRecords.creatorId, creator.id))
      .all(),
    db.select().from(schema.campaigns).where(and(eq(schema.campaigns.creatorId, creator.id), eq(schema.campaigns.userId, userId))).all(),
    db.select().from(schema.outreachMessages).where(and(eq(schema.outreachMessages.opportunityId, opp.id), eq(schema.outreachMessages.direction, "outbound"))).orderBy(asc(schema.outreachMessages.createdAt)).get(),
  ]);
  const vertical = (sponsor.productVerticals as string[])[0];
  const relevant = videos
    .filter((v) => v.k && ((v.k.productVerticals as Array<{ label: string }>) ?? []).some((p) => p.label === vertical))
    .concat(videos)
    .filter((v, i, arr) => arr.findIndex((x) => x.c.id === v.c.id) === i)
    .sort((a, b2) => (b2.c.views ?? 0) - (a.c.views ?? 0));
  // Historical results only from mature, recorded campaigns.
  const history = [];
  for (const camp of campaigns.slice(0, 5)) {
    const obs = await db.select().from(schema.campaignObservations).where(and(eq(schema.campaignObservations.campaignId, camp.id), eq(schema.campaignObservations.maturity, "mature"))).orderBy(desc(schema.campaignObservations.observedAt)).get();
    if (!obs) continue;
    const sp = await db.select({ n: schema.sponsors.brandName }).from(schema.sponsors).where(eq(schema.sponsors.id, camp.sponsorId)).get();
    history.push({ sponsor: sp?.n ?? "a sponsor", approved: obs.approvedConversions, clicks: obs.outboundClicks });
  }
  let projection = null;
  if (b.includeProjections && opp.forecastId) {
    const snap = await getOwnedSnapshot(db, userId, opp.forecastId);
    const f = snap?.result as unknown as Forecast | undefined;
    if (f && f.expectedApproved != null) projection = { approved: f.expectedApproved, eventLabel: CONVERSION_FAMILY_LABELS[f.family].plural, hits: f.expectedHits };
  }
  const topics = [...new Set(videos.map((v) => v.k?.topic).filter((t): t is string => !!t))];
  const geo = Object.entries(audience?.geography ?? {})
    .filter(([k]) => k !== "OTHER")
    .map(([code, share]) => ({ code, share }))
    .sort((a, x) => x.share - a.share);
  const draft = generateDraft(b.kind, {
    creatorName: creator.creatorName,
    channelName: creator.channelName,
    platform: creator.platform,
    channelUrl: creator.channelUrl,
    subscribers: creator.subscribers,
    medianViews: creator.medianViews,
    niche: creator.primaryNiche,
    topTopics: topics,
    exampleVideos: relevant.slice(0, 3).map((v) => ({ title: v.c.title, views: v.c.views })),
    topGeographies: geo,
    brandName: sponsor.brandName,
    productName: null,
    partnershipType: opp.agreedGuaranteedFeeMinor ? "hybrid" : b.kind === "sponsorship_proposal" ? "sponsorship" : "affiliate",
    conceptNote: b.conceptNote ?? null,
    historicalResults: history,
    includeProjections: b.includeProjections,
    projection,
    proposedFeeMinor: opp.agreedGuaranteedFeeMinor,
    previousSubject: prevMsg?.subject ?? null,
    agreedTerms: opp.agreedTerms,
  });
  const issues = checkMessage({ subject: draft.subject, body: draft.body, isReply: !!prevMsg && b.kind !== "initial_inquiry", optedOut: opp.optedOut, followUpsSent: opp.followUpsSent });
  return c.json({ draft, issues, mailto: mailtoLink(opp.contactEmail, draft.subject, draft.body), gmail: gmailComposeLink(opp.contactEmail, draft.subject, draft.body) });
});

outreachRoutes.post("/outreach/:id/messages", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, messageCreateSchema);
  if (b.direction === "outbound" && b.status === "sent") throw new ApiError(400, "confirm_required", "Save the draft first, then confirm it was sent.");
  if (opp.optedOut && b.direction === "outbound") throw new ApiError(409, "opted_out", "This brand opted out of further contact.");
  const id = newId("msg_");
  await c.var.db.insert(schema.outreachMessages).values({
    id,
    opportunityId: opp.id,
    userId: c.var.user!.id,
    direction: b.direction,
    kind: b.kind ?? null,
    subject: b.subject,
    body: b.body,
    status: b.direction === "inbound" ? "received" : "draft",
    channel: b.channel,
    sentAt: b.direction === "inbound" ? nowIso(c) : null,
  });
  if (b.direction === "inbound") {
    // A reply stops the follow-up sequence and moves the conversation forward.
    await c.var.db.update(schema.outreachTasks).set({ status: "skipped", completedAt: nowIso(c) }).where(and(eq(schema.outreachTasks.opportunityId, opp.id), eq(schema.outreachTasks.status, "open")));
    if (["contacted", "follow_up_due", "ready_to_contact"].includes(opp.stage)) await touch(c, opp.id, { stage: "in_discussion" });
    else await touch(c, opp.id, {});
  }
  return c.json({ id }, 201);
});

outreachRoutes.patch("/outreach/:id/messages/:messageId", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, z.object({ subject: z.string().max(300).optional(), body: z.string().max(20000).optional() }));
  const msg = await c.var.db.select().from(schema.outreachMessages).where(and(eq(schema.outreachMessages.id, c.req.param("messageId")), eq(schema.outreachMessages.opportunityId, opp.id))).get();
  if (!msg) throw notFound("Message");
  if (msg.status !== "draft") throw new ApiError(409, "not_draft", "Sent messages can't be edited");
  await c.var.db.update(schema.outreachMessages).set(b).where(eq(schema.outreachMessages.id, msg.id));
  return c.json({ ok: true });
});

/** Explicit sent confirmation. Opening an email client never marks a message as sent. */
outreachRoutes.post("/outreach/:id/confirm-sent", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, confirmSentSchema);
  const db = c.var.db;
  const msg = await db.select().from(schema.outreachMessages).where(and(eq(schema.outreachMessages.id, b.messageId), eq(schema.outreachMessages.opportunityId, opp.id))).get();
  if (!msg) throw notFound("Message");
  if (msg.status !== "draft" || msg.direction !== "outbound") throw new ApiError(409, "already_sent", "This message is already marked as sent");
  if (opp.optedOut) throw new ApiError(409, "opted_out", "This brand opted out of further contact.");
  const sentAt = b.sentAt ? new Date(b.sentAt).toISOString() : nowIso(c);
  await db.update(schema.outreachMessages).set({ status: "sent", sentAt }).where(eq(schema.outreachMessages.id, msg.id));
  const isFollowUp = msg.kind === "follow_up_1" || msg.kind === "follow_up_2";
  const followUpsSent = opp.followUpsSent + (isFollowUp ? 1 : 0);
  let stage: PipelineStage = opp.stage as PipelineStage;
  if (["discovered", "shortlisted", "ready_to_contact", "follow_up_due"].includes(opp.stage)) stage = "contacted";
  await touch(c, opp.id, { stage, followUpsSent, lastContactedAt: sentAt });
  // Sending a message satisfies every open follow-up task for this opportunity; then schedule the next one per policy.
  await db.update(schema.outreachTasks).set({ status: "done", completedAt: sentAt }).where(and(eq(schema.outreachTasks.opportunityId, opp.id), eq(schema.outreachTasks.status, "open")));
  const inbound = await db.select({ id: schema.outreachMessages.id }).from(schema.outreachMessages).where(and(eq(schema.outreachMessages.opportunityId, opp.id), eq(schema.outreachMessages.direction, "inbound"))).get();
  const next = ["contacted", "follow_up_due"].includes(stage) ? nextFollowUp({ followUpsSent, lastContactedAt: sentAt, optedOut: opp.optedOut, replied: !!inbound }) : null;
  let task = null;
  if (next) {
    task = { id: newId("tk_"), opportunityId: opp.id, userId: c.var.user!.id, kind: next.kind, dueDate: next.dueDate, note: next.kind === "follow_up_1" ? "Suggested: 5 business days after first contact" : "Suggested: 7 business days after the first follow-up (last automatic follow-up)" };
    await db.insert(schema.outreachTasks).values(task);
  }
  return c.json({ ok: true, stage, nextTask: task });
});

outreachRoutes.post("/outreach/:id/follow-up", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, followUpSchema);
  if (opp.optedOut) throw new ApiError(409, "opted_out", "This brand opted out of further contact.");
  const due = b.dueDate?.slice(0, 10) ?? isoDate(new Date((c.var.config.now?.() ?? new Date()).getTime() + 3 * 86400000));
  const id = newId("tk_");
  await c.var.db.insert(schema.outreachTasks).values({ id, opportunityId: opp.id, userId: c.var.user!.id, kind: "custom", dueDate: due, note: b.note ?? "Creator-scheduled follow-up" });
  if (opp.stage === "contacted") await touch(c, opp.id, { stage: "follow_up_due" });
  return c.json({ id, dueDate: due }, 201);
});

outreachRoutes.post("/outreach/:id/notes", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, noteCreateSchema);
  const id = newId("nt_");
  await c.var.db.insert(schema.outreachNotes).values({ id, opportunityId: opp.id, userId: c.var.user!.id, body: b.body });
  await touch(c, opp.id, {});
  return c.json({ id }, 201);
});

outreachRoutes.post("/outreach/:id/close", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const b = await body(c, closeSchema);
  await c.var.db.update(schema.outreachTasks).set({ status: "skipped", completedAt: nowIso(c) }).where(and(eq(schema.outreachTasks.opportunityId, opp.id), eq(schema.outreachTasks.status, "open")));
  await touch(c, opp.id, { stage: "declined_closed", closedReason: b.reason, optedOut: b.reason === "opted_out" ? true : opp.optedOut });
  if (b.note) await c.var.db.insert(schema.outreachNotes).values({ id: newId("nt_"), opportunityId: opp.id, userId: c.var.user!.id, body: `Closed (${b.reason.replace(/_/g, " ")}): ${b.note}` });
  return c.json({ ok: true });
});

/** Attach a fresh immutable forecast snapshot to an opportunity. */
outreachRoutes.post("/outreach/:id/forecast", async (c) => {
  const opp = await ownedOpportunity(c, c.req.param("id"));
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, opp.creatorId);
  const { forecast } = await forecastFor(c.var.db, c.var.user!.id, creator, opp.sponsorId, { programId: opp.programId, now: c.var.config.now?.() });
  const fid = await saveSnapshot(c.var.db, c.var.user!.id, creator, forecast, "saved", "Attached to outreach");
  await touch(c, opp.id, { forecastId: fid });
  return c.json({ forecastId: fid });
});
