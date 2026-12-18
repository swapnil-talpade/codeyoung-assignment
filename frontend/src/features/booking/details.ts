/** The parent's details: what they type, how it is checked, and how it is sent. */

import type { FieldProblem } from "@/api/errors"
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
export const DETAILS_FIELDS: DetailsField[] = ["parentName", "email", "childName", "grade"]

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
  if (grade && !isGrade(grade)) errors.grade = "Enter a grade from 1 to 12, or leave it empty."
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

/** Splits the server's problems into those beside a field and those about the request as a whole. */
export function fromServerProblems(problems: FieldProblem[]): {
  fields: DetailsErrors
  general: string[]
} {
  const fields: DetailsErrors = {}
  const general: string[] = []
  for (const problem of problems) {
    const field = SERVER_PATHS[problem.field]
    if (field) fields[field] ??= problem.message
    else general.push(problem.message)
  }
  return { fields, general }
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
