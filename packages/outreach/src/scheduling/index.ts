/**
 * Follow-up policy (spec §17.6): first follow-up five business days after the initial outreach,
 * second follow-up seven business days after the first, then stop unless the creator re-initiates.
 */
import { addBusinessDays, isoDate } from "@kyn/shared";

export const FIRST_FOLLOW_UP_BUSINESS_DAYS = 5;
export const SECOND_FOLLOW_UP_BUSINESS_DAYS = 7;
export const MAX_AUTOMATIC_FOLLOW_UPS = 2;

export interface FollowUpState {
  followUpsSent: number;
  lastContactedAt: string | null;
  optedOut: boolean;
  replied: boolean;
}

/** Returns the next suggested follow-up, or null when policy says to stop. */
export function nextFollowUp(state: FollowUpState): { kind: "follow_up_1" | "follow_up_2"; dueDate: string } | null {
  if (state.optedOut || state.replied || !state.lastContactedAt) return null;
  if (state.followUpsSent >= MAX_AUTOMATIC_FOLLOW_UPS) return null;
  const days = state.followUpsSent === 0 ? FIRST_FOLLOW_UP_BUSINESS_DAYS : SECOND_FOLLOW_UP_BUSINESS_DAYS;
  return { kind: state.followUpsSent === 0 ? "follow_up_1" : "follow_up_2", dueDate: isoDate(addBusinessDays(state.lastContactedAt, days)) };
}

export function taskBucket(dueDate: string, today: string): "overdue" | "today" | "upcoming" {
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return "upcoming";
}
