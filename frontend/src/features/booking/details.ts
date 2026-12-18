/** The parent's details: what they type, how it is checked, and how it is sent. */

import type { BookingRequest } from "@/api/types"

export interface Details {
  parentName: string
  email: string
  childName: string
  grade: string
}

export type DetailsField = keyof Details
export type DetailsErrors = Partial<Record<DetailsField, string>>

export const EMPTY_DETAILS: Details = { parentName: "", email: "", childName: "", grade: "" }

/** Form order, so focus goes to the first problem a sighted parent would see. */
const DETAILS_FIELDS: DetailsField[] = ["parentName", "email", "childName", "grade"]

const GRADE_RULE = "Enter a grade from 1 to 12, or leave it empty."

/** The server checks addresses properly; this only catches a typing slip before sending. */
const PLAUSIBLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateDetails(details: Details): DetailsErrors {
  const errors: DetailsErrors = {}
  if (!details.parentName.trim()) errors.parentName = "Enter your name."
  const email = details.email.trim()
  if (!email) errors.email = "Enter your email address."
  else if (!PLAUSIBLE_EMAIL.test(email)) errors.email = "Enter an email address like name@example.com."
  if (!details.childName.trim()) errors.childName = "Enter your child's name."
  const grade = details.grade.trim()
  if (grade && !isGrade(grade)) errors.grade = GRADE_RULE
  return errors
}

function isGrade(value: string): boolean {
  return /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 12
}

export function firstInvalidField(errors: DetailsErrors): DetailsField | undefined {
  return DETAILS_FIELDS.find((field) => errors[field])
}

/** The DOM id of a field's input, so focus can be moved to it. */
export function fieldId(field: DetailsField): string {
  return `details-${field}`
}

/** Where the server's field paths, such as "parent.email", land in the form. */
const SERVER_PATHS: Record<string, DetailsField> = {
  "parent.name": "parentName",
  "parent.email": "email",
  "child.name": "childName",
  "child.grade": "grade",
}

/**
 * What to say beside a field the server refused. The server's own wording is written for
 * developers, so the form says it in its own words, restating the whole rule.
 */
const SERVER_REFUSALS: Record<DetailsField, string> = {
  parentName: "Check your name. It can be up to 80 characters.",
  email: "Check your email address. It should look like name@example.com.",
  childName: "Check your child's name. It can be up to 80 characters.",
  grade: GRADE_RULE,
}

/** A message for each form field among the paths the server refused. Empty if none is. */
export function fromRefusedFields(paths: string[]): DetailsErrors {
  const errors: DetailsErrors = {}
  for (const path of paths) {
    const field = SERVER_PATHS[path]
    if (field) errors[field] = SERVER_REFUSALS[field]
  }
  return errors
}

export function toBookingRequest(
  details: Details,
  startUtc: string,
  timezone: string,
): BookingRequest {
  const grade = details.grade.trim()
  return {
    start_utc: startUtc,
    parent: { name: details.parentName.trim(), email: details.email.trim(), timezone },
    child: { name: details.childName.trim(), grade: grade ? Number(grade) : null },
  }
}
