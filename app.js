const RANGES = [7, 14, 30, 60];
const DAYS = 30;
const SCOPE = "metal";
const SCOPES = [
  ["metal", "METAL"],
  ["heavy", "+ HARDCORE & PUNK"],
  ["all", "EVERYTHING"],
];
const ZONE = "America/New_York";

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

const real = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso)) && shift(iso, 0) === iso;

const short = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// The address carries the whole view; anything unreadable in it falls back to the default.
const read = (data, now) => {
  const params = new URLSearchParams(location.search);
  const date = params.get("date");
  const days = Number(params.get("days"));
  const scope = params.get("scope");
  const genre = params.get("genre");

  return {
    date: real(date) ? date : now,
    days: RANGES.includes(days) ? days : DAYS,
    scope: Object.hasOwn(data.scopes, scope) ? scope : SCOPE,
    venue: params.get("venue") || null,
    genre: data.genres.some(({ slug }) => slug === genre) ? genre : null,
  };
};

const address = (view, now) => {
  const params = new URLSearchParams();
  if (view.date !== now) params.set("date", view.date);
  if (view.days !== DAYS) params.set("days", view.days);
  if (view.scope !== SCOPE) params.set("scope", view.scope);
  if (view.venue) params.set("venue", view.venue);
  if (view.genre) params.set("genre", view.genre);
  const query = params.toString();
  return query ? `?${query}` : location.pathname;
};

const nights = (shows) => {
  const grouped = [];
  for (const show of shows) {
    const night = grouped.at(-1);
    if (night && night[0].date === show.date) night.push(show);
    else grouped.push([show]);
  }
  return grouped;
};

const render = (data) => {
  const now = today();
  const view = read(data, now);
  const last = shift(view.date, view.days - 1);
  const venues = Object.fromEntries(data.venues.map((venue) => [venue.slug, venue]));
  const families = Object.fromEntries(data.genres.map(({ slug, family }) => [slug, family]));
  const unfolded = document.getElementById("genres-fold")?.getAttribute("aria-expanded") === "true";

  const inScope = data.shows.filter(
    (show) =>
      show.date >= view.date &&
      show.date <= last &&
      data.scopes[view.scope].includes(show.verdict) &&
      (!view.venue || show.venue === view.venue),
  );
  const shown = view.genre ? inScope.filter((show) => show.genres.includes(view.genre)) : inScope;
  const counts = data.genres
    .map(({ slug }) => [slug, inScope.filter((show) => show.genres.includes(slug)).length])
    .filter(([_slug, count]) => count > 0);

  const link = (changes, attrs, ...children) =>
    h("a", { ...attrs, href: address({ ...view, ...changes }, now), "data-view": "" }, ...children);
  const chip = (active, changes, ...children) =>
    link(changes, { class: active ? "chip chip-active" : "chip" }, ...children);
  const toggled = (field, value) => ({ [field]: view[field] === value ? null : value });
  const genre = (slug) => h("span", { class: `genre genre-${families[slug]}` }, slug);
  const arrow = () => h("span", { "aria-hidden": "true" });

  const act = (billed) =>
    h(
      "li",
      { class: `act act-${billed.filing}${billed.headliner ? " act-headliner" : ""}`, title: billed.note },
      h("span", { class: "act-name" }, billed.name),
      billed.genres.map(genre),
      billed.time && h("span", { class: "set-time" }, billed.time),
    );

  const article = (show) =>
    h(
      "article",
      { id: show.id, class: `show show-${show.verdict}` },
      h("div", { class: "when" }, show.doors),
      h(
        "div",
        { class: "what" },
        h(
          "p",
          { class: "where" },
          h("span", { class: `verdict verdict-${show.verdict}` }, show.label),
          h("a", { class: "venue", href: venues[show.venue].url }, venues[show.venue].name),
          h("span", { class: "hood" }, venues[show.venue].neighborhood),
        ),
        show.acts.length === 0 && h("h3", { class: "title" }, show.title),
        h("ul", { class: "bill" }, show.acts.map(act)),
        h(
          "p",
          { class: "particulars" },
          show.particulars.map((particular) => h("span", {}, particular)),
          show.tickets && h("a", { class: "tickets", href: show.tickets }, "TICKETS"),
        ),
      ),
    );

  fill(
    document.getElementById("controls"),
    h(
      "nav",
      { class: "scopes", "aria-label": "How wide a net" },
      SCOPES.map(([scope, label]) => chip(view.scope === scope, { scope, genre: null }, label)),
    ),
    h(
      "nav",
      { class: "ranges", "aria-label": "How many nights" },
      link({ date: shift(view.date, -view.days) }, { class: "chip step", "aria-label": "Earlier nights" }, arrow()),
      RANGES.map((days) => chip(view.days === days, { days }, String(days))),
      h("span", { class: "unit" }, `NIGHTS FROM ${short(view.date)}`),
      link({ date: shift(view.date, view.days) }, { class: "chip step step-on", "aria-label": "Later nights" }, arrow()),
      view.date !== now && link({ date: now }, { class: "chip" }, "TODAY"),
    ),
    counts.length > 0 &&
      h(
        "div",
        { class: "genre-bar" },
        h(
          "button",
          { type: "button", id: "genres-fold", class: "chip fold", "aria-controls": "genres", "aria-expanded": String(unfolded) },
          "GENRES",
          h("span", { class: "count" }, String(counts.length)),
          h("span", { class: "caret", "aria-hidden": "true" }),
        ),
        view.genre &&
          link(
            { genre: null },
            { class: "chip chosen", "aria-label": `Stop narrowing to ${view.genre}` },
            genre(view.genre),
            h("span", { class: "drop", "aria-hidden": "true" }, "×"),
          ),
      ),
    counts.length > 0 &&
      h(
        "nav",
        { id: "genres", class: "genres", "aria-label": "Genre" },
        data.families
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
                  chip(view.genre === slug, toggled("genre", slug), genre(slug), " ", h("span", { class: "count" }, String(count))),
                ),
              ),
            ),
          ),
      ),
  );

  fill(
    document.getElementById("calendar"),
    h(
      "p",
      { class: "tally" },
      h("span", { class: "total" }, h("strong", {}, String(shown.length)), shown.length === 1 ? " show" : " shows"),
      h("a", { class: "download", href: `feeds/${view.scope}.ics` }, "ADD TO CALENDAR (.ics)"),
    ),
    shown.length === 0 &&
      h(
        "p",
        { class: "empty" },
        "Nothing heavy on the books for these nights. ",
        view.scope !== "all" && link({ scope: "all", genre: null }, {}, "See everything the venues have listed."),
      ),
    nights(shown).map((night) =>
      h("section", { class: "night" }, h("h2", { class: "night-date" }, night[0].night), night.map(article)),
    ),
  );

  fill(
    document.getElementById("venues"),
    data.venues.map((venue) =>
      h(
        "li",
        { id: `venue-${venue.slug}` },
        link(toggled("venue", venue.slug), { "aria-current": view.venue === venue.slug && "true" }, venue.name),
        h("span", { class: "meta" }, `${venue.ahead} · ${venue.read}`),
      ),
    ),
  );
};

const start = (data) => {
  document.addEventListener("click", (event) => {
    const fold = event.target.closest("#genres-fold");
    if (fold) fold.setAttribute("aria-expanded", String(fold.getAttribute("aria-expanded") !== "true"));

    const link = event.target.closest("a[data-view]");
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (link.closest("#genres")) document.getElementById("genres-fold").setAttribute("aria-expanded", "false");
    history.pushState(null, "", link.href);
    render(data);
  });
  window.addEventListener("popstate", () => render(data));
  render(data);
};

const fail = () =>
  fill(document.getElementById("calendar"), h("p", { class: "empty" }, "The calendar could not be read. Try again in a minute."));

fetch("shows.json")
  .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
  .then(start, fail);
