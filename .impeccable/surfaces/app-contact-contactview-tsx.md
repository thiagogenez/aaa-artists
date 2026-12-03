---
version: 1
slug: "app-contact-contactview-tsx"
primary_target: "app/contact/ContactView.tsx"
related_targets: [".impeccable/prototypes/booking-concierge/index.html"]
---

# Booking Concierge prototype brief

- **Mode and job:** Operate. Promoters and event organisers build one event enquiry containing a
  mixed lineup of known artists and open recommendation slots, then provide shared event, total
  budget, contact, and review information.
- **Entry:** Customers select one or more artists from a visible roster or ask AAA for a
  recommendation. Each named artist shows their published genre and official artwork. The final
  checkbox with question-mark artwork opens a recommendation note. The first selection enables Continue
  to event.
- **Interaction:** Five steps — Artists, Event, Budget, Contact, Review. A slot may be a selected
  artist or an agency recommendation. Both types can coexist. Event details and total budget are shared,
  while each slot carries its own optional artist preferences.
- **Prototype boundary:** Local, clickable, responsive light/dark demonstration with no backend,
  matching engine, persistence guarantee, or enquiry delivery. Recommendation controls capture
  intent only and must not present generated matches as available functionality.
- **Responsive rule:** The booking question sits beside the roster on desktop and above it on mobile.
  Recommendations follow the named artists. A sticky action bar appears after the first selection.

## Approved composition inventory

| Ingredient | Commitment | Prototype medium |
| --- | --- | --- |
| Page ground | Near-black `#0b0b0c`; light theme uses established `#f8f8f8` | CSS token |
| Panels | Flat `#0c0c0c`, one-pixel `#373737` rules, square corners | Semantic HTML/CSS |
| Primary text | Sampled `#f4f3f3`; system sans with direct weight hierarchy | HTML/CSS |
| Primary action | Sampled off-white `#f7f7f7` with black text | Button/CSS |
| Site identity | Existing AAA Artists logo; no new raster identity asset | `public/logo.png` copy |
| Progress | Five sequential labels with active underline | Ordered navigation/CSS |
| Artist requests | Named artists and recommendations with inline editing | Semantic list |
| Preferences | Native disclosure and form controls under each request | Form HTML/JS |
| Responsive state | Desktop columns, stacked mobile controls, 44px touch targets | CSS |
| Motion | One brief clipped step reveal; reduced-motion removes it | CSS animation |

No image-native content from the comp ships in the prototype. The approved comp is a north-star
reference, not a raster layer in the interface.
