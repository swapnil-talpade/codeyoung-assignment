import type { RouteObject } from "react-router"

import { Layout } from "@/components/layout"
import { NotFoundPage } from "@/components/not-found-page"
import { RouteError } from "@/components/route-error"
import { BookingPage } from "@/features/booking/booking-page"
import { ConfirmationPage } from "@/features/booking/confirmation-page"
import { MentorRosterPage } from "@/features/mentor/mentor-roster-page"
import { MentorSchedulePage } from "@/features/mentor/mentor-schedule-page"

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      {
        // Inside the layout, so a page that fails to render keeps the header and footer.
        errorElement: <RouteError />,
        children: [
          { index: true, element: <BookingPage /> },
          { path: "bookings/:bookingId", element: <ConfirmationPage /> },
          { path: "mentor", element: <MentorRosterPage /> },
          { path: "mentor/:mentorId", element: <MentorSchedulePage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
]
