import { artists } from "@/data/artists";
import ContactView from "./ContactView";
import { createPageMetadata } from "@/lib/site";

const description =
  "Send a booking enquiry for one or more AAA Artists DJs. Share the date, venue, capacity and budget and we'll get back to you within 48 hours.";

export const metadata = createPageMetadata({
  title: "Book Electronic Music DJs",
  description,
  path: "/contact",
  socialTitle: "Book Artists — AAA Artists",
  imageAlt: "Book AAA Artists",
});

export default function ContactPage() {
  // Only what the roster rows show reaches the client; data/artists already sorts A–Z.
  const roster = artists.map(({ name, slug, genre, image }) => ({ name, slug, genre, image }));
  return <ContactView roster={roster} />;
}
