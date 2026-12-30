OpenAgent.rest({
  id: "wikipedia", description: "Wikipedia search and summaries (no key)", base: "https://en.wikipedia.org",
  actions: {
    search:  {description: "Search articles", args: {srsearch: ""}, path: "/w/api.php", defaults: {action: "query", list: "search", format: "json", origin: "*"}, query: ["srsearch"]},
    summary: {description: "Article summary by title", args: {title: ""}, path: "/api/rest_v1/page/summary/{title}"}
  }
});
OpenAgent.rest({
  id: "hackernews", description: "Hacker News API (no key)", base: "https://hacker-news.firebaseio.com/v0",
  actions: {
    top:  {description: "IDs of top stories", path: "/topstories.json"},
    item: {description: "Get an item by id", args: {id: 1}, path: "/item/{id}.json"}
  }
});
OpenAgent.rest({
  id: "weather", description: "Open-Meteo forecast and geocoding (no key)", base: "https://api.open-meteo.com/v1",
  actions: {
    forecast: {description: "Current weather + forecast", args: {latitude: 0, longitude: 0}, path: "/forecast", defaults: {current_weather: true, daily: "temperature_2m_max,temperature_2m_min,precipitation_sum", timezone: "auto"}, query: ["latitude", "longitude"]}
  }
});
OpenAgent.rest({
  id: "geocode", description: "Find coordinates for a place name (no key)", base: "https://geocoding-api.open-meteo.com/v1",
  actions: { search: {description: "Geocode a name", args: {name: ""}, path: "/search", defaults: {count: 3}, query: ["name"]} }
});
OpenAgent.rest({
  id: "crypto", description: "CoinGecko prices (no key)", base: "https://api.coingecko.com/api/v3",
  actions: { price: {description: "Price. ids like 'bitcoin,ethereum'", args: {ids: "bitcoin", vs_currencies: "usd"}, path: "/simple/price", query: ["ids", "vs_currencies"]} }
});
OpenAgent.rest({
  id: "discord", description: "Post to a Discord channel via webhook", auth: [{key: "webhook", label: "Webhook URL"}],
  base: "", actions: {}
});
OpenAgent.register({
  id: "discord", description: "Post to a Discord channel via webhook", auth: [{key: "webhook", label: "Webhook URL"}],
  actions: { post: {description: "Send a message", args: {content: ""}, run: (a, ctx) => ctx.http(ctx.creds().webhook, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({content: a.content})})} }
});
