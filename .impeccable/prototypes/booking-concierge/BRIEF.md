# Booking Concierge prototype brief

- **Mode and job:** Operate. Promoters and event organisers build one event enquiry containing a
  mixed lineup of known artists and open recommendation slots, then provide shared event, total
  budget, contact, and review information.
- **Interaction:** Artists, Event, Budget, Contact, Review. Customers select artists directly
  from the roster or ask AAA for suggestions. Each suggestion includes a sound note. Each
  selection has a disclosure for role, style and BPM, and only one opens at a time.
  The closed disclosure summarises the chosen values. Swapping an artist uses the roster checkboxes. Valid artist
  links preselect the artist. Removing a request offers Undo, including its preferences.
  Tempo uses two native selects, BPM from and BPM to, from 100 to 180 in steps of five. Any
  keeps that bound open, and a reversed range is swapped. The other choices use native select menus.
  The event date and hours can each remain unconfirmed. Organisers can add the stages or rooms
  hosting their requested AAA artists, with a name and estimated audience for each if known.
  The stage plan is organised by stage: one card per stage, with its name and people expected
  in the card header and its AAA artists listed inside. All requested artists start on one
  shared stage. The organiser can continue immediately or use Add stage below the cards. With
  two or more stages, each artist row has Move to, and each card has Add artist for an artist
  playing more than one stage. A set keeps its estimated time when moved. An artist always
  keeps at least one stage. Any stage can be removed, with Undo. Its artists who have no other
  stage join the first stage with their times. An empty stage is a form error: its Add artist
  gets a red border with the message below it, and Next stays on Event, focusing that control,
  until the organiser adds an artist or removes the stage. Every field error in the flow uses
  this one pattern: red control, message underneath, focus on the first invalid field. Add stage becomes available when every existing stage has
  an AAA set. Review links directly to the stage plan for corrections.
  Estimated set times can be supplied before the organiser names the stages. The
  `?stages=plan#event` demo starts with C-Systems and Thiago Genez on one shared stage.
  `?stages=move#event` adds example start times of 22:00 and 23:00 for those artists.
  Each artist can play more than one stage. Each selected
  stage can carry that artist’s estimated set time, including an overnight finish. Event hours
  and set times can be supplied independently. The event and review steps flag overlaps and gaps
  of 15 minutes or less between the same artist’s sets on different stages of the same night.
  These advisories leave the enquiry open to submit. The same booking flow supports a mixed
  festival lineup and a whole night programmed by AAA. The total budget covers the AAA artists.
- **Prototype boundary:** Local, clickable, responsive light/dark demonstration with no backend,
  matching engine, persistence guarantee, or enquiry delivery. Recommendation controls capture
  intent only and must not present generated matches as available functionality.
- **Responsive rule:** The booking question sits beside the list on desktop and above it on mobile.
  Recommendations follow all named artists and use the same checkbox. Continue stays within
  reach as the roster scrolls. Event panels remain stacked at every viewport size.
- **Review coverage:** Each reviewer checks both Artists and Event on smartphone, tablet, and
  desktop. Include a focused recommendation note, a tentative date and time, proceeding with
  the shared stage, and adding a stage and moving one artist with their time estimate.

## Approved composition inventory

| Ingredient | Commitment | Prototype medium |
| --- | --- | --- |
| Page ground | Near-black `#0b0b0c`; light theme uses established `#f8f8f8` | CSS token |
| Panels | Flat bodies, lifted gray headers, 1px rules, square corners | HTML/CSS |
| Primary text | Sampled `#f4f3f3`; system sans with direct weight hierarchy | HTML/CSS |
| Primary action | Sampled off-white `#f7f7f7` with black text | Button/CSS |
| Site identity | Existing AAA Artists logo; no new raster identity asset | `public/logo.png` copy |
| Progress | Five labels with a monochrome active state | Ordered navigation/CSS |
| Artist requests | Roster with official profile artwork, genres and native checkboxes | HTML and local WebP |
| Agency recommendation | Final checkbox row with question-mark artwork | HTML and local WebP |
| Preferences | Native disclosure, selects and recommendation note | Form HTML/JS |
| Step actions | Continue below the artist choices, Back and Next on subsequent steps | Button/CSS |
| Responsive state | Split desktop view, stacked mobile view, 44px touch targets | CSS |
| Motion | One brief clipped step reveal; reduced-motion removes it | CSS animation |

No image-native content from the comp ships in the prototype. The approved comp is a north-star
reference, not a raster layer in the interface.
