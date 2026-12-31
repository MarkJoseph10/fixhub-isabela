import { Link } from "react-router-dom";
import { ChevronDown, Gavel } from "lucide-react";

// Bidding rules page (English). Mirrors the server-side rules exactly:
// long-term bidding, no buy now, PHP 1,000 starting minimum, +PHP 100
// minimum increment, anti-snipe, winner deadline, bogus bidder ban.
const RULES = [
  {
    title: "How bidding works",
    items: [
      "Bidding is long-term, not a short live auction. Each listing shows its own start and end date set by FixHub, and runs at least 24 hours.",
      "There is no buy now option. The highest valid bid at the end time wins.",
      "The starting bid is at least ₱1,000. Every next bid must be at least ₱100 higher than the current highest bid.",
      "A bid placed in the last 2 minutes extends the bidding by 2 minutes, so nobody wins by last-second sniping.",
      "Some listings have a hidden reserve price. If the reserve is not reached, FixHub may relist the unit or offer it to the highest bidder."
    ]
  },
  {
    title: "Who can bid",
    items: [
      "Most listings need no account: your name and a working Philippine mobile number are enough, and a Messenger name is optional but helps. A listing marked account required needs a signed-in FixHub account.",
      "Bids from a signed-in account are marked verified account in the bid history. Guest bids are allowed but FixHub can see they are unverified.",
      "Your contact number is never shown publicly. Bid history only shows a masked name, the amount, and the time.",
      "Bidding is a commitment to buy at your bid amount if you win. Bid only if you are sure and have the money ready."
    ]
  },
  {
    title: "Winning and payment",
    items: [
      "FixHub messages the winner using the contact number or Messenger name provided. The winner must reply within the deadline shown on the listing, counted from when FixHub starts contacting the winner.",
      "If the winner does not reply in time or declines, the unit is offered to the next highest bidder with the same reply deadline.",
      "There is no online payment. Meetup is in Aurora, Isabela. You test the actual unit first, then pay.",
      "Check the photos, repair history, test results, and honest defects on the listing before bidding. What is written there is what you get."
    ]
  },
  {
    title: "Bogus bids",
    items: [
      "Fake bids, unreachable numbers, and winners who disappear are banned from future bidding, by contact number and by account.",
      "Rapid-fire bidding is rate limited. You cannot outbid yourself while you are already the highest bidder.",
      "FixHub can void a bogus bid, cancel a listing, or relist a unit when needed to keep bidding fair."
    ]
  },
  {
    title: "Meetup safety",
    items: [
      "Meet in a public place in Aurora, Isabela during shop hours.",
      "Test the unit fully before paying: screen, buttons, camera, charging, and anything listed in the test results.",
      "Never send a deposit to anyone claiming to sell a FixHub bidding unit. FixHub does not ask for deposits for bidding."
    ]
  }
];

export default function BiddingRulesPage() {
  return (
    <main className="page-shell py-4 sm:py-8">
      <h1 className="text-2xl font-bold text-white sm:text-3xl">Bidding rules</h1>
      <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400 sm:text-sm sm:leading-6">
        Fair and simple: tested units, honest condition, real photos, and meetup test before
        payment in Aurora, Isabela.
      </p>
      <div className="mt-4 grid items-start gap-2.5 lg:grid-cols-2">
        {RULES.map((section) => (
          <details key={section.title} className="fx-accordion fx-card overflow-hidden rounded-[18px]" open={section === RULES[0]}>
            <summary className="flex min-h-[52px] items-center gap-2 px-4 py-3">
              <span className="flex-1 font-bold text-white">{section.title}</span>
              <span className="text-xs text-slate-400">{section.items.length} rules</span>
              <ChevronDown size={18} className="fx-acc-chevron text-slate-400" />
            </summary>
            <ul className="space-y-2 border-t border-white/10 px-4 py-3 text-sm leading-6 text-slate-300">
              {section.items.map((item) => (
                <li key={item} className="flex gap-2">
                  <Gavel size={14} className="fx-acctext mt-1 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
      <Link to="/bidding" className="fx-btn-primary mt-5 min-h-11 !py-2.5">
        <Gavel size={16} /> See live bidding listings
      </Link>
    </main>
  );
}
