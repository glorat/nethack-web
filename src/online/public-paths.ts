/** The server's public addresses the site passes through to it, under /v1/: anything else, a query string included, isn't. */
export const KNOWN = /^\/v1\/(leaderboard(\/month|\/today)?\.json|firsts\.json|live\.json|recent\.json|players\/[A-Za-z][A-Za-z0-9]{2,19}\.json|games\/([A-Za-z0-9_-]{22}|[0-9a-f-]{36})(\.json|\/card\.png|\/story\.json|\/recording\.txt))$/;
