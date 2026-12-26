const RANGES = [7, 14, 30, 60];
const SPANS = [1, 2, 3, ...RANGES];
const DAYS = 30;
const STRIP = 14;
const NAME = 80;
const PAUSE = 150;
const SCOPE = "metal";
const SCOPES = [
  ["metal", "METAL"],
  ["heavy", "+ HARDCORE & PUNK"],
  ["all", "EVERYTHING"],
];
const LIKINGS = [
  [null, "EVERY SHOW"],
  ["yes", "PICKS"],
  ["maybe", "+ MAYBES"],
];
const LIKED = { yes: "picks", maybe: "picks-and-maybes" };
const FILE = "nyc-metal";
const ZONE = "America/New_York";
const BRAND = document.title.split(" · ").at(-1);
const DAY = 86400000;

const present = (child) => child !== null && child !== undefined && child !== false;

const h = (tag, attrs, ...children) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (present(value)) node.setAttribute(name, value);
  }
  node.append(...children.flat().filter(present));
  return node;
};

const fill = (node, ...children) => node.replaceChildren(...children.flat().filter(present));

// What is drawn after a node that has to stay in the page: taken out and put back, the
// search box would lose the keyboard in the middle of a name.
const follow = (node, ...children) => {
  while (node.nextSibling) node.nextSibling.remove();
  node.after(...children.flat().filter(present));
};

const today = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const { year, month, day } = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${year}-${month}-${day}`;
};

const shift = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const apart = (later, earlier) => Math.round((Date.parse(later) - Date.parse(earlier)) / DAY);

const real = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso)) && shift(iso, 0) === iso;

const worded = (iso, options) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
const weekday = (iso) => worded(iso, { weekday: "short" });
const dayOfMonth = (iso) => worded(iso, { day: "numeric" });
const day = (iso) => worded(iso, { weekday: "short", month: "short", day: "numeric" });
const nightOf = (iso) => worded(iso, { weekday: "long", month: "long", day: "numeric" });
const RELATIVE = ["Tonight", "Tomorrow"];
const span = (first, last) => (first === last ? day(first) : `${day(first)} – ${day(last)}`);
const tally = (count) => (count === 1 ? "1 show" : `${count} shows`);

// Monday is 1 and Sunday 7; a weekend under way runs from today.
const presets = (now) => {
  const weekdayNumber = new Date(`${now}T00:00:00Z`).getUTCDay() || 7;
  const friday = shift(now, Math.max(5 - weekdayNumber, 0));
  return [
    { label: "TONIGHT", date: now, days: 1 },
    { label: "TOMORROW", date: shift(now, 1), days: 1 },
    { label: "THIS WEEKEND", date: friday, days: 7 - Math.max(weekdayNumber, 5) + 1 },
  ];
};

const strip = (date, now) => {
  const weeks = Math.max(Math.floor(apart(date, now) / 7), 0);
  const first = shift(now, weeks * 7);
  return Array.from({ length: STRIP }, (_night, index) => shift(first, index));
};

// A name is looked for by its words, whatever their case, accents and punctuation, and a
// name with an apostrophe as one word too: "Slaughter's" answers to "slaughter" and "slaughters".
const plain = (text) => text.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
const wordsOf = (text) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const said = (text) => [...wordsOf(plain(text)), ...wordsOf(plain(text).replace(/['’]/g, ""))];
const printed = (show) => [show.title, ...show.acts.map((act) => act.name)].flatMap(said);

const named = (text) => {
  const squeezed = (text || "").split(/\s+/).filter(Boolean).join(" ");
  return [...squeezed].slice(0, NAME).join("").trimEnd() || null;
};

// The address carries the whole view; anything unreadable in it falls back to the default.
const read = (data, now) => {
  const params = new URLSearchParams(location.search);
  const date = params.get("date");
  const days = Number(params.get("days"));
  const scope = params.get("scope");
  const liking = params.get("liking");
  const asked = (params.get("genre") || "").split(/\s+/);
  const genres = data.genres.map(({ slug }) => slug).filter((slug) => asked.includes(slug));

  return {
    date: real(date) ? date : now,
    days: SPANS.includes(days) ? days : DAYS,
    scope: Object.hasOwn(data.scopes, scope) ? scope : SCOPE,
    // A browser can hold a copy of the document written before any show was read for
    // his taste: it names no likings, and none is taken from the address.
    liking: Object.hasOwn(data.likings || {}, liking) ? liking : null,
    venue: params.get("venue") || null,
    act: named(params.get("act")),
    genres: genres.sort(),
  };
};

const address = (view, now) => {
  const params = new URLSearchParams();
  if (view.date !== now) params.set("date", view.date);
  if (view.days !== DAYS) params.set("days", view.days);
  if (view.scope !== SCOPE) params.set("scope", view.scope);
  if (view.liking) params.set("liking", view.liking);
  if (view.venue) params.set("venue", view.venue);
  if (view.genres.length > 0) params.set("genre", view.genres.join(" "));
  if (view.act) params.set("act", view.act);
  const query = params.toString();
  return query ? `?${query}` : location.pathname;
};

const run = (show) => JSON.stringify([show.venue, show.title, show.acts.map((act) => act.name)]);

// Night by night and, within a night, venue by venue. A bill that plays a venue on several
// of the nights listed is a run: its first night says which nights it returns, the later
// ones point back to the first.
const agenda = (shows) => {
  const runs = new Map();
  for (const show of shows) runs.set(run(show), [...(runs.get(run(show)) || []), show]);

  const nights = [];
  for (const show of shows) {
    const [opening, ...later] = runs.get(run(show));
    const returns = later.filter(
      (other, index) => other.date !== show.date && later.findIndex((night) => night.date === other.date) === index,
    );
    const row = opening === show ? { show, opening: null, returns } : { show, opening, returns: [] };

    let night = nights.at(-1);
    if (!night || night.date !== show.date) {
      night = { date: show.date, name: show.night, houses: [] };
      nights.push(night);
    }

    let house = night.houses.find(({ venue }) => venue === show.venue);
    if (!house) {
      house = { venue: show.venue, rows: [] };
      night.houses.push(house);
    }

    house.rows.push(row);
  }
  return nights;
};

let listed = { uids: new Set(), name: `${FILE}.ics` };

const render = (data) => {
  const now = today();
  const moment = Date.now();
  const view = read(data, now);
  const last = shift(view.date, view.days - 1);
  const venues = Object.fromEntries(data.venues.map((venue) => [venue.slug, venue]));
  const families = Object.fromEntries(data.genres.map(({ slug, family }) => [slug, family]));
  const unfolded = Object.fromEntries(
    ["genres", "venues"].map((name) => [
      name,
      document.getElementById(`${name}-fold`)?.getAttribute("aria-expanded") === "true",
    ]),
  );

  const box = document.getElementById("act");
  if (named(box.value) !== view.act) box.value = view.act || "";

  const asked = wordsOf(plain(view.act || ""));
  const bills = (show) => asked.every((word) => show.words.some((spoken) => spoken.startsWith(word)));
  const carries = (show) => view.genres.length === 0 || view.genres.some((slug) => show.genres.includes(slug));
  // A liking takes in every scope: what he would like is not all filed under metal.
  const liked = (show) => !view.liking || data.likings[view.liking].includes(show.liking);
  // A browser can hold a copy of the document older than this script, in which a show has
  // no end: such a show stays listed.
  const anywhere = data.shows.filter(
    (show) =>
      (view.liking || data.scopes[view.scope].includes(show.verdict)) &&
      !(Date.parse(show.ends) < moment) &&
      liked(show) &&
      bills(show),
  );
  const within = (show) => show.date >= view.date && show.date <= last;
  const stillOn = anywhere.filter((show) => !view.venue || show.venue === view.venue);
  const inView = stillOn.filter(within);
  const shown = inView.filter(carries);
  const listable = stillOn.filter(carries);
  const perNight = Map.groupBy(listable, (show) => show.date);
  // A venue's count is what choosing it would list, so the venue chosen narrows no count.
  const perVenue = Map.groupBy(anywhere.filter(within).filter(carries), (show) => show.venue);
  const later = view.act ? listable.filter((show) => show.date > last) : [];
  const counts = data.genres
    .map(({ slug }) => [slug, inView.filter((show) => show.genres.includes(slug)).length])
    .filter(([_slug, count]) => count > 0);

  const applied = [
    ...(view.act ? [{ name: `“${view.act}”`, genre: null, drop: { act: null } }] : []),
    ...view.genres.map((slug) => ({
      name: slug,
      genre: slug,
      drop: { genres: view.genres.filter((other) => other !== slug) },
    })),
    ...(view.venue ? [{ name: venues[view.venue]?.name || view.venue, genre: null, drop: { venue: null } }] : []),
  ];
  const words = span(view.date, last);

  listed = {
    uids: new Set(shown.map((show) => show.uid)),
    name: [FILE, LIKED[view.liking], view.venue, asked.join("-") || null, ...view.genres, view.date, view.days === 1 ? "1-night" : `${view.days}-nights`].filter(present).join("-") + ".ics",
  };

  document.title = [words, ...applied.filter(({ genre }) => !genre).map(({ name }) => name), view.genres.join(", "), BRAND]
    .filter((part) => part !== "")
    .join(" · ");

  const link = (key, changes, attrs, ...children) =>
    h("a", { ...attrs, href: address({ ...view, ...changes }, now), "data-view": key }, ...children);
  const chip = (key, active, changes, ...children) =>
    link(key, changes, { class: active ? "chip chip-active" : "chip", "aria-current": active && "true" }, ...children);
  const toggledGenres = (slug) =>
    view.genres.includes(slug) ? view.genres.filter((other) => other !== slug) : [...view.genres, slug].sort();
  const genre = (slug) => h("span", { class: `genre genre-${families[slug]}` }, slug);
  const arrow = () => h("span", { "aria-hidden": "true" });
  const step = view.days === 1 ? 1 : 7;
  const back = shift(view.date, -step);

  const fold = (name, label, count) =>
    h(
      "button",
      { type: "button", id: `${name}-fold`, class: "chip fold", "aria-controls": name, "aria-expanded": String(unfolded[name]) },
      label,
      h("span", { class: "count" }, String(count)),
      h("span", { class: "caret", "aria-hidden": "true" }),
    );

  const act = (billed) =>
    h(
      "li",
      { class: `act act-${billed.filing}${billed.headliner ? " act-headliner" : ""}`, title: billed.note },
      h("span", { class: "act-name" }, billed.name),
      billed.genres.map(genre),
      billed.time && h("span", { class: "set-time" }, billed.time),
    );

  const doors = (show) =>
    h(
      "div",
      { class: "when" },
      show.starts ? h("time", { datetime: show.starts }, show.doors) : h("span", {}, show.doors),
      h("span", { class: `verdict verdict-${show.verdict}` }, show.label),
      show.pick && h("span", { class: `liking liking-${show.liking}` }, show.pick),
    );

  const why = (show) =>
    (show.why || []).length > 0 && h("p", { class: "why" }, show.why.map((phrase) => h("span", {}, phrase)));

  const tickets = (show) => show.tickets && h("a", { class: "tickets", href: show.tickets }, "TICKETS");

  // A browser can hold a copy of shows.json that gives no headings.
  const heading = (show) => ("heading" in show ? show.heading : show.acts.length === 0 && show.title);

  const billing = (show) => [
    heading(show) && h("h3", { class: "title" }, heading(show)),
    h("ul", { class: "bill" }, show.acts.map(act)),
  ];

  const where = (show) =>
    h(
      "p",
      { class: "where" },
      h("a", { class: "venue", href: venues[show.venue].url }, venues[show.venue].name),
      " ",
      h("span", { class: "hood" }, venues[show.venue].neighborhood),
    );

  const article = ({ show, opening, returns }) =>
    opening
      ? h(
          "article",
          { id: show.id, class: `show show-again show-${show.verdict}` },
          doors(show),
          h("div", { class: "what" }, h("h3", { class: "title" }, show.title)),
          h(
            "div",
            { class: "details" },
            where(show),
            h(
              "p",
              { class: "particulars" },
              h("span", {}, "as on ", h("a", { href: `#${opening.id}` }, opening.night)),
              tickets(show),
            ),
          ),
        )
      : h(
          "article",
          { id: show.id, class: `show show-${show.verdict}` },
          doors(show),
          h("div", { class: "what" }, billing(show), why(show)),
          h(
            "div",
            { class: "details" },
            where(show),
            h(
              "p",
              { class: "particulars" },
              show.particulars.map((particular) => h("span", {}, particular)),
              returns.length > 0 &&
                h("span", {}, `and ${returns.length} more night${returns.length === 1 ? "" : "s"}, to ${returns.at(-1).night}`),
              tickets(show),
            ),
          ),
        );

  const night = ({ date, name, houses }) => {
    const rows = houses.flatMap((house) => house.rows);
    return h(
      "section",
      { id: `night-${date}`, class: "night" },
      h(
        "h2",
        { class: "night-date" },
        RELATIVE[apart(date, now)] && h("span", { class: "relative" }, RELATIVE[apart(date, now)]),
        h("time", { datetime: date }, name),
        h("span", { class: "count" }, tally(rows.length)),
      ),
      rows.map(article),
    );
  };

  follow(
    document.getElementById("search"),
    h(
      "nav",
      { class: "scopes", "aria-label": "How wide a net" },
      SCOPES.map(([scope, label]) =>
        chip(`scope:${scope}`, !view.liking && view.scope === scope, { scope, liking: null, genres: [] }, label),
      ),
    ),
    data.likings &&
      h(
        "nav",
        { class: "likings", "aria-label": "To one listener's taste" },
        LIKINGS.map(([liking, label]) => chip(`liking:${liking}`, view.liking === liking, { liking }, label)),
      ),
    h(
      "nav",
      { class: "ranges", "aria-label": "Which nights" },
      h(
        "div",
        { class: "presets" },
        presets(now).map(({ label, date, days }) =>
          chip(`preset:${label}`, view.date === date && view.days === days, { date, days }, label),
        ),
      ),
      RANGES.map((days) => chip(`days:${days}`, view.days === days, { days }, String(days))),
      h("span", { class: "unit" }, "NIGHTS"),
    ),
    h(
      "nav",
      { class: "strip", "aria-label": "Jump to a night" },
      view.date > now
        ? link(
            "earlier",
            { date: back > now ? back : now },
            { class: "chip step", "aria-label": step === 1 ? "Previous night" : "Earlier nights" },
            arrow(),
          )
        : h("span", { class: "step step-off" }),
      h(
        "ol",
        { class: "strip-nights" },
        strip(view.date, now).map((date) => {
          const count = (perNight.get(date) || []).length;
          return h(
            "li",
            {},
            link(
              `night:${date}`,
              { date, days: 1 },
              {
                class: "strip-night",
                "aria-current": date >= view.date && date <= last && "date",
                "aria-label": `${nightOf(date)}: ${tally(count)}`,
              },
              h("span", { class: "strip-day" }, weekday(date)),
              h("span", { class: "strip-date" }, dayOfMonth(date)),
              h("span", { class: count === 0 ? "count count-none" : "count" }, String(count)),
            ),
          );
        }),
      ),
      link(
        "later",
        { date: shift(view.date, step) },
        { class: "chip step step-on", "aria-label": step === 1 ? "Next night" : "Later nights" },
        arrow(),
      ),
    ),
    h(
      "div",
      { class: "folds" },
      counts.length > 0 && fold("genres", "GENRES", counts.length),
      fold("venues", "VENUES", data.venues.length),
    ),
  );

  fill(
    document.getElementById("genres"),
    counts.length > 0 && [
      h("h2", {}, "GENRES"),
      ...data.families
        .map(({ family, name }) => [name, counts.filter(([slug]) => families[slug] === family)])
        .filter(([_name, members]) => members.length > 0)
        .map(([name, members]) =>
          h(
            "div",
            { class: "family" },
            h("span", { class: "family-name" }, name),
            h(
              "div",
              { class: "family-genres" },
              members.map(([slug, count]) =>
                chip(
                  `genre:${slug}`,
                  view.genres.includes(slug),
                  { genres: toggledGenres(slug) },
                  genre(slug),
                  " ",
                  h("span", { class: "count" }, String(count)),
                ),
              ),
            ),
          ),
        ),
      h("a", { class: "done", href: "#calendar" }, `See ${tally(shown.length)}`),
    ],
  );

  fill(
    document.getElementById("total"),
    h("strong", {}, String(shown.length)),
    shown.length === 1 ? " show " : " shows ",
    h("span", { class: "window" }, words),
  );

  fill(
    document.getElementById("applied"),
    applied.map(({ name, genre: slug, drop }) =>
      h(
        "li",
        {},
        link(
          `drop:${name}`,
          drop,
          { class: "chip chosen", "aria-label": `Stop narrowing to ${name}` },
          slug ? genre(slug) : h("span", {}, name),
          h("span", { class: "drop", "aria-hidden": "true" }, "×"),
        ),
      ),
    ),
    applied.length > 1 &&
      h("li", {}, link("clear", { genres: [], venue: null, act: null }, { class: "chip" }, "CLEAR ALL")),
  );

  const feed = `feeds/${view.scope}.ics`;
  const folder = location.pathname.replace(/[^/]*$/, "");

  fill(
    document.getElementById("feeds"),
    h("a", { class: "download", href: "feeds/all.ics", download: listed.name }, "ADD TO CALENDAR (.ics)"),
    h("a", { class: "subscribe", href: `webcal://${location.host}${folder}${feed}` }, "SUBSCRIBE"),
  );

  fill(
    document.getElementById("nights"),
    shown.length === 0 &&
      h(
        "p",
        { class: "empty" },
        "No shows on these nights. ",
        applied.length > 0 &&
          link("clear-empty", { genres: [], venue: null, act: null }, {}, "Drop what it is narrowed to."),
        " ",
        !view.liking && view.scope !== "all" && link("widen", { scope: "all", genres: [] }, {}, "See everything the venues have listed."),
        " ",
        view.liking && link("every", { liking: null }, {}, "See every show, picked or not."),
      ),
    agenda(shown).map(night),
    later.length > 0 &&
      h(
        "p",
        { class: "later" },
        `${tally(later.length)} after these nights. `,
        link("next", { date: later[0].date }, {}, `The next is on ${later[0].night}.`),
      ),
  );

  fill(
    document.getElementById("venue-list"),
    data.venues.map((venue) => {
      const count = (perVenue.get(venue.slug) || []).length;
      return h(
        "li",
        { id: `venue-${venue.slug}`, class: count === 0 && "venue-none" },
        link(
          `venue:${venue.slug}`,
          { venue: view.venue === venue.slug ? null : venue.slug },
          { "aria-current": view.venue === venue.slug && "true", title: venue.read },
          h("span", {}, venue.name),
          " ",
          h("span", { class: "count" }, String(count)),
        ),
      );
    }),
  );
};

const shut = (name) => document.getElementById(`${name}-fold`)?.setAttribute("aria-expanded", "false");

// The widest feed holds every show the page can list, so the shows on screen are picked
// out of it by UID rather than written a second time here.
const pick = (ics, uids) => {
  const [head, ...rest] = ics.split("BEGIN:VEVENT\r\n");
  const events = rest
    .map((block) => block.split("END:VEVENT\r\n")[0])
    .filter((event) => uids.has((/^UID:(.+)$/m.exec(event) || [])[1]));
  const body = events.map((event) => `BEGIN:VEVENT\r\n${event}END:VEVENT\r\n`).join("");
  return `${head.replace("END:VCALENDAR\r\n", "")}${body}END:VCALENDAR\r\n`;
};

const download = (link) =>
  fetch(link.href, { cache: "no-cache" })
    .then((response) => (response.ok ? response.text() : Promise.reject(response.status)))
    .then((ics) => {
      const file = URL.createObjectURL(new Blob([pick(ics, listed.uids)], { type: "text/calendar" }));
      h("a", { href: file, download: listed.name }).click();
      URL.revokeObjectURL(file);
    })
    .catch(() => location.assign(link.href));

// A name being typed takes the place of the address it was typed at, so the way back is
// to the page before the search and not to every letter of it.
const search = (data) => {
  const box = document.getElementById("act");
  let waiting;

  const look = () => {
    clearTimeout(waiting);
    const now = today();
    history.replaceState(null, "", address({ ...read(data, now), act: named(box.value) }, now));
    render(data);
  };

  box.addEventListener("input", () => {
    clearTimeout(waiting);
    waiting = setTimeout(look, PAUSE);
  });

  document.getElementById("search").addEventListener("submit", (event) => {
    event.preventDefault();
    look();
    box.blur();
  });
};

const start = (data) => {
  for (const show of data.shows) show.words = printed(show);

  document.addEventListener("click", (event) => {
    const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey;

    const fold = event.target.closest(".fold");
    if (fold) fold.setAttribute("aria-expanded", String(fold.getAttribute("aria-expanded") !== "true"));

    if (event.target.closest(".done")) shut("genres");

    const feed = event.target.closest("a.download");
    if (feed && plain) {
      event.preventDefault();
      download(feed);
    }

    const link = event.target.closest("a[data-view]");
    if (!link || !plain) return;
    event.preventDefault();
    if (link.closest("#venue-list")) shut("venues");
    history.pushState(null, "", link.href);
    render(data);
    document.querySelector(`a[data-view="${CSS.escape(link.dataset.view)}"]`)?.focus({ preventScroll: true });
  });
  window.addEventListener("popstate", () => render(data));
  search(data);
  render(data);
};

const fail = () =>
  fill(document.getElementById("nights"), h("p", { class: "empty" }, "The calendar could not be read. Try again in a minute."));

// The host lets a browser keep a file for ten minutes without asking, so a
// reload after a publish would print the calendar from before it.
fetch("shows.json", { cache: "no-cache" })
  .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
  .then(start, fail);
