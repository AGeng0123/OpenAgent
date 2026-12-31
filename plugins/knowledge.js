(() => {
  const R = OpenAgent.rest.bind(OpenAgent), pick = (list, fn) => (list || []).slice(0, 8).map(fn);
  R({id: "openalex", description: "OpenAlex: 250M+ scholarly papers", base: "https://api.openalex.org", actions: {
    search: {description: "Search papers", args: {search: ""}, path: "/works", defaults: {"per-page": 8}, query: ["search"], map: d => pick(d.results, w => ({title: w.title, year: w.publication_year, cited_by: w.cited_by_count, url: w.doi || w.id, authors: (w.authorships || []).slice(0, 4).map(a => a.author.display_name)}))}}});
  R({id: "crossref", description: "Crossref: DOI and publication metadata", base: "https://api.crossref.org", actions: {
    search: {description: "Search works", args: {query: ""}, path: "/works", defaults: {rows: 8}, query: ["query"], map: d => pick(d.message.items, w => ({title: (w.title || [])[0], doi: w.DOI, url: w.URL, year: w.issued && w.issued["date-parts"][0][0], journal: (w["container-title"] || [])[0]}))}}});
  R({id: "books", description: "Open Library: books and authors", base: "https://openlibrary.org", actions: {
    search: {description: "Search books", args: {q: ""}, path: "/search.json", defaults: {limit: 8}, query: ["q"], map: d => pick(d.docs, b => ({title: b.title, authors: b.author_name, year: b.first_publish_year, url: "https://openlibrary.org" + b.key}))}}});
  R({id: "dictionary", description: "English definitions and related words", base: "", actions: {
    define: {description: "Define a word", args: {word: ""}, path: "https://api.dictionaryapi.dev/api/v2/entries/en/{word}"},
    related: {description: "Words with a similar meaning", args: {ml: ""}, path: "https://api.datamuse.com/words", defaults: {max: 20}, query: ["ml"]}}});
  R({id: "places", description: "OpenStreetMap place and address lookup", base: "https://nominatim.openstreetmap.org", actions: {
    search: {description: "Find a place", args: {q: ""}, path: "/search", defaults: {format: "jsonv2", limit: 5}, query: ["q"], map: d => pick(d, p => ({name: p.display_name, lat: p.lat, lon: p.lon, type: p.type}))}}});
  R({id: "money", description: "Exchange rates (European Central Bank via Frankfurter)", base: "https://api.frankfurter.app", actions: {
    convert: {description: "Convert between currencies", args: {amount: 1, from: "USD", to: "EUR"}, path: "/latest", defaults: {from: "USD"}, query: ["amount", "from", "to"]}}});
  R({id: "worldbank", description: "World Bank country indicators", base: "https://api.worldbank.org/v2", actions: {
    indicator: {description: "e.g. country CN, indicator SP.POP.TOTL or NY.GDP.MKTP.CD", args: {country: "US", indicator: "SP.POP.TOTL"}, path: "/country/{country}/indicator/{indicator}", defaults: {format: "json", per_page: 12}, map: d => pick(d[1], x => ({year: x.date, value: x.value}))}}});
  R({id: "earthquakes", description: "USGS earthquake feed", base: "https://earthquake.usgs.gov/fdsnws/event/1", actions: {
    recent: {description: "Recent quakes above a magnitude", args: {minmagnitude: 5}, path: "/query", defaults: {format: "geojson", limit: 10, orderby: "time"}, query: ["minmagnitude"], map: d => pick(d.features, f => ({mag: f.properties.mag, place: f.properties.place, time: new Date(f.properties.time).toISOString(), url: f.properties.url}))}}});
})();
