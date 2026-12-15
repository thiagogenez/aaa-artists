"use client";

import { usePathname } from "next/navigation";
import { isBookingPage } from "./Navbar";

/** The booking enquiry replaces the site footer with its own privacy line (#107). */
export default function SiteFooterGate({ children }: { children: React.ReactNode }) {
  return isBookingPage(usePathname()) ? null : children;
}
