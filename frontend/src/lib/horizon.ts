/**
 * How many dates a loading screen draws placeholders for. A class can be booked up to
 * 14 days ahead, which as a rule reaches 15 calendar dates. The server decides the real
 * number, so a different one only makes the placeholder a row out.
 */
export const EXPECTED_DAYS = 15
