import { writeFileSync, mkdirSync } from 'node:fs';

const TOKEN = process.env.STATS_TOKEN || process.env.GITHUB_TOKEN;
const LOGIN = process.env.STATS_LOGIN || 'OnePunchMonk';
if (!TOKEN) {
  console.error('Missing STATS_TOKEN / GITHUB_TOKEN');
  process.exit(1);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${TOKEN}`, 'content-type': 'application/json', 'user-agent': 'profile-stats' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`GraphQL ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  return body.data;
}

const now = new Date();
const { user } = await gql(
  `query($l:String!){ user(login:$l){ name login createdAt
    issues { totalCount }
    pullRequests(states: MERGED) { totalCount }
    repositoriesContributedTo(first:1, includeUserRepositories:false,
      contributionTypes:[COMMIT,PULL_REQUEST,ISSUE,PULL_REQUEST_REVIEW]) { totalCount }
  } }`,
  { l: LOGIN },
);
if (!user) throw new Error(`No such user: ${LOGIN}`);

// contributions, one query per calendar year (API caps a range at one year)
let commits = 0;
let reviews = 0;
const dayMap = new Map();
for (let y = new Date(user.createdAt).getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
  const from = new Date(Date.UTC(y, 0, 1)).toISOString();
  const to = (y === now.getUTCFullYear() ? now : new Date(Date.UTC(y, 11, 31, 23, 59, 59))).toISOString();
  const { user: u } = await gql(
    `query($l:String!,$from:DateTime!,$to:DateTime!){ user(login:$l){ contributionsCollection(from:$from,to:$to){
      totalCommitContributions totalPullRequestReviewContributions
      contributionCalendar { weeks { contributionDays { date weekday contributionCount } } }
    } } }`,
    { l: LOGIN, from, to },
  );
  const c = u.contributionsCollection;
  commits += c.totalCommitContributions;
  reviews += c.totalPullRequestReviewContributions;
  for (const w of c.contributionCalendar.weeks)
    for (const d of w.contributionDays) dayMap.set(d.date, { weekday: d.weekday, count: d.contributionCount });
}
const days = [...dayMap.entries()].map(([date, v]) => ({ date, ...v })).sort((a, b) => (a.date < b.date ? -1 : 1));

// streaks (today with 0 contributions does not break a streak)
let longest = 0, run = 0;
for (const d of days) { run = d.count > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].count > 0) current++;
  else if (i !== days.length - 1) break;
}

// languages across owned, non-fork repos
const bytes = {}, colors = {};
let cursor = null, more = true;
while (more) {
  const { user: u } = await gql(
    `query($l:String!,$c:String){ user(login:$l){ repositories(first:100, ownerAffiliations:OWNER, isFork:false, after:$c){
      pageInfo { hasNextPage endCursor }
      nodes { languages(first:50, orderBy:{field:SIZE,direction:DESC}){ edges { size node { name color } } } }
    } } }`,
    { l: LOGIN, c: cursor },
  );
  for (const r of u.repositories.nodes)
    for (const e of r?.languages?.edges ?? []) {
      bytes[e.node.name] = (bytes[e.node.name] || 0) + e.size;
      if (e.node.color) colors[e.node.name] = e.node.color;
    }
  more = u.repositories.pageInfo.hasNextPage;
  cursor = u.repositories.pageInfo.endCursor;
}
const total = Object.values(bytes).reduce((s, b) => s + b, 0) || 1;
const langs = Object.entries(bytes)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 8)
  .map(([name, b]) => ({ name, pct: Math.round((b / total) * 1000) / 10, color: colors[name] ?? null }));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const md = (s) => { const t = new Date(`${s}T00:00:00Z`); return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`; };
const last7 = days.slice(-7);

const out = {
  name: user.name || user.login,
  login: user.login,
  commits,
  mergedPrs: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  reviews,
  contributedTo: user.repositoriesContributedTo.totalCount,
  currentStreak: current,
  longestStreak: longest,
  contribYear: days.slice(-365).reduce((s, d) => s + d.count, 0),
  week: last7.map((d) => ({ day: WD[d.weekday], date: d.date, count: d.count })),
  weekStart: md(last7[0].date),
  weekEnd: md(last7[last7.length - 1].date),
  langs,
  updatedAt: now.toISOString(),
};
mkdirSync('assets', { recursive: true });
writeFileSync('assets/stats-data.json', `${JSON.stringify(out, null, 2)}\n`);
console.log('wrote assets/stats-data.json', JSON.stringify({ commits, langs: langs.map((l) => `${l.name} ${l.pct}%`) }));
