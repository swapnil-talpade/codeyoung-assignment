import { describe, expect, it } from "vitest"

import {
  firstInvalidField,
  fromServerProblems,
  toBookingRequest,
  validateDetails,
  type Details,
} from "@/features/booking/details"

const filled: Details = {
  parentName: "Dana Whitfield",
  email: "dana@example.com",
  childName: "Leo",
  grade: "5",
}

describe("validateDetails", () => {
  it("accepts complete details, with or without a grade", () => {
    expect(validateDetails(filled)).toEqual({})
    expect(validateDetails({ ...filled, grade: "" })).toEqual({})
  })

  it("asks for each missing name and the email address", () => {
    expect(validateDetails({ parentName: " ", email: "", childName: "", grade: "" })).toEqual({
      parentName: "Enter your name.",
      email: "Enter your email address.",
      childName: "Enter your child's name.",
    })
  })

  it("catches an email address with a typing slip", () => {
    for (const email of ["dana@example", "dana example.com", "dana@@example.com"]) {
      expect(validateDetails({ ...filled, email }).email).toBe(
        "Enter an email address like name@example.com.",
      )
    }
  })

  it("accepts grades 1 to 12 only", () => {
    for (const grade of ["0", "13", "5.5", "five", "-1"]) {
      expect(validateDetails({ ...filled, grade }).grade).toBe(
        "Enter a grade from 1 to 12, or leave it empty.",
      )
    }
    expect(validateDetails({ ...filled, grade: "12" }).grade).toBeUndefined()
  })

  it("names the first problem in the order the form shows them", () => {
    expect(firstInvalidField({ grade: "x", email: "y" })).toBe("email")
    expect(firstInvalidField({})).toBeUndefined()
  })
})

describe("fromServerProblems", () => {
  it("places each problem beside its field, and keeps the rest for the whole form", () => {
    expect(
      fromServerProblems([
        { field: "parent.email", message: "value is not a valid email address" },
        { field: "child.grade", message: "Input should be less than or equal to 12" },
        { field: "start_utc", message: "Input should be a valid datetime" },
      ]),
    ).toEqual({
      fields: {
        email: "value is not a valid email address",
        grade: "Input should be less than or equal to 12",
      },
      general: ["Input should be a valid datetime"],
    })
  })
})

describe("toBookingRequest", () => {
  it("trims what was typed and sends an empty grade as null", () => {
    expect(
      toBookingRequest(
        { parentName: " Dana Whitfield ", email: " dana@example.com", childName: "Leo ", grade: "" },
        "2027-03-16T21:00:00Z",
        "America/New_York",
      ),
    ).toEqual({
      start_utc: "2027-03-16T21:00:00Z",
      parent: { name: "Dana Whitfield", email: "dana@example.com", timezone: "America/New_York" },
      child: { name: "Leo", grade: null },
    })
  })

  it("sends the grade as a number", () => {
    expect(toBookingRequest(filled, "2027-03-16T21:00:00Z", "America/New_York").child.grade).toBe(5)
  })
})
