(() => {
  const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
  const json = async url => { const r = await fetch(url, {headers: {Accept: "application/json"}}); if (!r.ok) throw new Error("Wikidata HTTP " + r.status); return r.json(); };
  const labels = async ids => {
    const out = {};
    for (let i = 0; i < ids.length; i += 50) { const j = await json(WD + "action=wbgetentities&languages=en&props=labels&ids=" + ids.slice(i, i + 50).join("|")); Object.entries(j.entities || {}).forEach(([k, v]) => { out[k] = (v.labels && v.labels.en && v.labels.en.value) || k; }); }
    return out;
  };
  const value = s => { const v = s.mainsnak.datavalue && s.mainsnak.datavalue.value; if (v == null) return null; return typeof v !== "object" ? v : v.id ? {id: v.id} : v.time ? v.time.replace(/^\+/, "").slice(0, 10) : v.amount ? v.amount.replace(/^\+/, "") : v.text || (v.latitude != null ? v.latitude + ", " + v.longitude : null); };
  OpenAgent.register({
    id: "wikidata", description: "Structured facts from Wikidata: properties of an entity, or a SPARQL query",
    actions: {
      facts: {description: "Facts about an entity id such as Q42", args: {id: "Q42"}, allowed: ["id"], async run(a, ctx) {
        if (!/^Q\d+$/.test(a.id)) throw new Error("id must look like Q42; find it with search.web");
        const e = (await json(WD + "action=wbgetentities&languages=en&props=labels|descriptions|claims&ids=" + a.id)).entities[a.id];
        if (!e || e.missing != null) throw new Error("No entity " + a.id);
        const claims = Object.entries(e.claims || {}).filter(([, list]) => list[0].mainsnak.datatype !== "external-id").slice(0, 45).map(([p, list]) => [p, list.filter(x => x.rank !== "deprecated").slice(0, 4).map(value).filter(x => x != null)]).filter(x => x[1].length);
        const want = [...new Set(claims.flatMap(([p, v]) => [p, ...v.filter(x => x && x.id).map(x => x.id)]))];
        const L = await labels(want), facts = {};
        claims.forEach(([p, v]) => { facts[L[p] || p] = v.map(x => x && x.id ? L[x.id] || x.id : x).join("; "); });
        return {cite: window.OARepo.addSource(ctx.session, "https://www.wikidata.org/wiki/" + a.id, (e.labels.en || {}).value || a.id), label: (e.labels.en || {}).value, description: (e.descriptions.en || {}).value, facts};
      }},
      sparql: {description: "Run a SPARQL SELECT on query.wikidata.org (add a LIMIT)", args: {query: ""}, allowed: ["query"], async run(a) {
        const j = await json("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(a.query));
        return (j.results.bindings || []).slice(0, 50).map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v.value])));
      }}
    }
  });
})();
