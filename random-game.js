// Random Power 4 College Football / NFL Game — Minimalist Lock Screen Widget
// Scriptable script
// Picks a random game from the NFL and Power 4 college football (ACC, Big Ten,
// Big 12, SEC). What's actually being played decides the sport. The first step
// below that has any games wins, and one of its games is picked at random:
//
//     1. Live games, either sport (even ones that started before midnight)
//     2. Today's games, either sport: still to kick off, plus final scores,
//        which stay until midnight. On Mondays with an NFL game, Sunday's NFL
//        finals are mixed in too.
//     3. Nothing today: all games in the next 6 days
//     4. Nothing coming up: the latest day with finals in the past 6 days
//
// In steps 3 and 4 the weekday only breaks the tie: NFL is tried first on
// Sunday, Monday and Thursday, college on the other days.
//
// [logo] rank AWAY ............ score
// [logo] rank HOME ............ score
// City · Day H:MM AM/PM ....... CONF
//
// CONF is the conference for a conference matchup (title games included), OOC
// otherwise, CFP or Bowl in the college postseason, and NFL for the pros.
// Playoff and bowl games appear once ESPN has named a Power 4 team in them.
//
// NOTE ON LOGOS: iOS renders lock-screen accessory widgets in a single tint
// color (monochrome), ignoring image color — so team logos will show up as
// white/tinted silhouettes, not their actual colors. This is an iOS
// limitation, not something the script can override. Logos still look good
// as clean shapes; just don't expect team colors on the lock screen itself.
// (On the home screen, if you also add this as a home-screen widget, logos
// WILL show in full color.)
//
// NOTE ON "ROTATE WHEN I OPEN MY PHONE": iOS doesn't expose an unlock/wake
// event to widgets — WidgetKit decides when to re-run a widget's script
// based on its own refresh budget, not on lock-screen taps. The script
// already picks a new random game every time it *does* run, and below we
// set `refreshAfterDate` a few minutes out to ask iOS for a reload as soon
// as it reasonably can, which in practice makes it feel like it changes
// most times you check your phone — but there's no way to force "every
// single unlock" from a Scriptable widget.

// ESPN conference ids for the Power 4.
const CONFERENCES = { "1": "ACC", "4": "Big 12", "5": "Big Ten", "8": "SEC" }

// Days the NFL is tried first when nothing is on (0 = Sunday, 1 = Monday, 4 = Thursday).
const NFL_DAYS = [0, 1, 4]

const API = "https://site.api.espn.com/apis/site/v2/sports/football"

const isPower4 = team => team.conferenceId in CONFERENCES
const statusOf = event => event.competitions[0].status.type

// Set when any scoreboard request fails, so an empty result can be reported
// as a connection problem and not as a day without football.
let fetchFailed = false

// Each URL is asked for once per run, failures included: the upcoming and recent
// results steps can want the same week, and a hung one shouldn't stall twice.
const boards = new Map()

function fetchBoard(url) {
  if (!boards.has(url)) boards.set(url, requestBoard(url))
  return boards.get(url)
}

// Tries twice: each sport hangs off one request, so a single dropped one would
// otherwise remove that sport altogether. Returns null if both attempts fail.
async function requestBoard(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const req = new Request(url)
      req.timeoutInterval = 8 // seconds; the default of 60 is long enough to stall the widget
      const data = await req.loadJSON()
      if (data.events) return data
    } catch (e) {}
  }
  fetchFailed = true
  return null
}

// groups=80 is all of FBS in one request; keeping only games with a Power 4
// team gives the same list as asking for the four conferences one by one.
// Teams not yet named (unannounced bowls) have no conference and drop out.
const LEAGUES = {
  cfb: {
    url: `${API}/college-football/scoreboard?limit=300&groups=80`,
    keep: e => e.competitions[0].competitors.some(c => isPower4(c.team)),
  },
  nfl: {
    url: `${API}/nfl/scoreboard?limit=100`,
    keep: e => !e.competitions[0].competitors.every(c => c.team.abbreviation === "TBD"),
  },
}

function addEvents(league, board) {
  if (!board) return
  for (const e of board.events.filter(league.keep)) league.events.set(e.id, e)
}

// ESPN's undated scoreboard returns the current week (the NFL's turns over on
// Wednesday) along with the season calendar.
async function loadLeague(key) {
  const league = { key, ...LEAGUES[key], events: new Map() }
  league.base = await fetchBoard(league.url)
  addEvents(league, league.base)
  // What the undated board covers during the bowls is unverified, so ask for
  // the whole postseason as well.
  if (key === "cfb" && league.base?.season?.type === 3) {
    addEvents(league, await fetchBoard(`${league.url}&seasontype=3`))
  }
  return league
}

// Adds the calendar weeks that overlap the span from `from` to `to`. ESPN
// rejects date ranges on this endpoint, so other weeks are requested by number.
async function loadWeeks(league, from, to) {
  const sections = league.base?.leagues?.[0]?.calendar || []
  const current = `${league.base?.season?.type}-${league.base?.week?.number}`
  const queries = []
  for (const section of sections) {
    const type = Number(section.value)
    if (type !== 2 && type !== 3) continue // regular season and postseason only
    for (const week of section.entries || []) {
      if (new Date(week.endDate) < from || new Date(week.startDate) > to) continue
      if (type === 2 && `${type}-${week.value}` === current) continue // already loaded
      queries.push(`${league.url}&seasontype=${type}&week=${week.value}`)
    }
  }
  const weeks = await Promise.all(queries.map(fetchBoard))
  weeks.forEach(w => addEvents(league, w))
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}

function addDays(date, delta) {
  const d = new Date(date)
  d.setDate(d.getDate() + delta)
  return d
}

// Whole calendar days from today to `date` in local time: 0 today, -1 yesterday.
function dayOffset(date) {
  const midnight = d => new Date(d).setHours(0, 0, 0, 0)
  return Math.round((midnight(date) - midnight(new Date())) / 864e5)
}

const isLive = e => statusOf(e).state === "in"
const isUpcoming = e => statusOf(e).state === "pre"
// `completed` skips canceled and postponed games, which ESPN also files under "post".
const isFinal = e => statusOf(e).state === "post" && statusOf(e).completed

// Walks the leagues in order and returns the first one's matches, loading more
// weeks for a league only if what it already has comes up empty.
async function firstLeagueWith(leagues, matches, fromDay, toDay) {
  for (const league of leagues) {
    let found = [...league.events.values()].filter(matches)
    if (found.length === 0) {
      await loadWeeks(league, addDays(new Date(), fromDay), addDays(new Date(), toDay))
      found = [...league.events.values()].filter(matches)
    }
    if (found.length > 0) return found.map(event => ({ event, league: league.key }))
  }
  return []
}

// The ladder described in the header comment. Returns the games to pick from.
async function findPool() {
  const leagues = await Promise.all([loadLeague("nfl"), loadLeague("cfb")])
  const all = matches => leagues.flatMap(l =>
    [...l.events.values()].filter(e => matches(e, l.key)).map(event => ({ event, league: l.key })))

  const live = all(isLive)
  if (live.length > 0) return live

  const onToday = e => dayOffset(e.date) === 0 && (isUpcoming(e) || isFinal(e))
  const today = all(onToday)
  if (today.length > 0) {
    const mondayNight = new Date().getDay() === 1 && today.some(g => g.league === "nfl")
    if (!mondayNight) return today
    return today.concat(all((e, key) => key === "nfl" && dayOffset(e.date) === -1 && isFinal(e)))
  }

  const [nfl, cfb] = leagues
  const ordered = NFL_DAYS.includes(new Date().getDay()) ? [nfl, cfb] : [cfb, nfl]

  const soon = e => isUpcoming(e) && dayOffset(e.date) >= 1 && dayOffset(e.date) <= 6
  const upcoming = await firstLeagueWith(ordered, soon, 1, 6)
  if (upcoming.length > 0) return upcoming

  const recent = e => isFinal(e) && dayOffset(e.date) >= -6 && dayOffset(e.date) < 0
  const finals = await firstLeagueWith(ordered, recent, -6, 0)
  if (finals.length === 0) return []
  const latest = Math.max(...finals.map(g => dayOffset(g.event.date)))
  return finals.filter(g => dayOffset(g.event.date) === latest)
}

// The footer's right-hand tag. College title games come through with
// conferenceCompetition false, so two teams from one conference also count.
function tagFor(event, league) {
  if (league === "nfl") return "NFL"
  const comp = event.competitions[0]
  if (event.season?.type === 3) {
    const note = (comp.notes || []).map(n => n.headline).join(" ")
    return note.includes("College Football Playoff") ? "CFP" : "Bowl"
  }
  const teams = comp.competitors.map(c => c.team)
  const sameConf = teams.every(t => isPower4(t) && t.conferenceId === teams[0].conferenceId)
  const confTeam = teams.find(isPower4)
  return (sameConf || comp.conferenceCompetition) ? CONFERENCES[confTeam.conferenceId] : "OOC"
}

// Turns a { event, league } pick into the flat game-info object the widget
// rendering code consumes.
function buildGameInfo({ event, league }) {
  const comp = event.competitions[0]
  const home = comp.competitors.find(c => c.homeAway === "home")
  const away = comp.competitors.find(c => c.homeAway === "away")

  // City only: "City, ST" crowded the conference tag off the footer.
  const venueLabel = comp.venue?.address?.city || comp.venue?.fullName || ""

  // curatedRank.current is 1-25 for ranked teams, 99 (or absent) otherwise.
  const rankOf = c => {
    const r = c.curatedRank?.current
    return (r && r <= 25) ? r : null
  }

  return {
    confLabel: tagFor(event, league),
    homeAbbr: home.team.abbreviation || home.team.shortDisplayName,
    awayAbbr: away.team.abbreviation || away.team.shortDisplayName,
    homeRank: rankOf(home),
    awayRank: rankOf(away),
    homeScore: home.score,
    awayScore: away.score,
    homeLogo: home.team.logo,
    awayLogo: away.team.logo,
    date: new Date(event.date),
    // false while the kickoff time is unannounced; ESPN then sends midnight.
    timeKnown: comp.timeValid !== false,
    state: comp.status.type.state,
    statusDetail: comp.status.type.shortDetail,
    venueLabel,
  }
}

async function getRandomGame() {
  const pool = await findPool()
  return pool.length > 0 ? buildGameInfo(pickRandom(pool)) : null
}

function formatDayTime(date, timeKnown) {
  const dayFmt = new DateFormatter()
  dayFmt.dateFormat = "EEE"
  const timeFmt = new DateFormatter()
  timeFmt.dateFormat = "h:mm a"
  return `${dayFmt.string(date)} ${timeKnown ? timeFmt.string(date) : "TBD"}`
}

async function loadLogoImage(url) {
  try {
    const req = new Request(url)
    return await req.loadImage()
  } catch (e) {
    return null
  }
}

async function createWidget() {
  const widget = new ListWidget()
  widget.backgroundColor = Color.black()
  // Accessory rectangular is tiny — trim the default insets so content
  // doesn't get clipped top/bottom.
  widget.setPadding(1, 9, 1, 9)

  // Ask iOS to consider reloading (and thus re-rolling the random game)
  // again soon. This won't force a refresh on every unlock — WidgetKit
  // still governs the actual budget — but it's the closest lever
  // Scriptable exposes to "change it often."
  widget.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000) // 5 min out

  const game = await getRandomGame()

  // Dim white for secondary/label text — gives the hierarchy a premium,
  // editorial feel instead of everything shouting at full brightness.
  const dimWhite = new Color("#ffffff", 0.6)

  if (!game) {
    const noGameText = widget.addText(fetchFailed ? "Can't reach ESPN" : "No games found")
    noGameText.font = Font.lightSystemFont(14)
    noGameText.textColor = dimWhite
    return widget
  }

  const [awayLogoImg, homeLogoImg] = await Promise.all([
    loadLogoImage(game.awayLogo),
    loadLogoImage(game.homeLogo),
  ])

  // One row per team — logo + rank (if ranked) + abbreviation on the left,
  // score (or nothing, pre-game) right-aligned.
  function addTeamRow(container, logoImg, abbr, rank, score) {
    const row = container.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()

    if (logoImg) {
      const img = row.addImage(logoImg)
      img.imageSize = new Size(11, 11)
      row.addSpacer(5)
    }

    if (rank) {
      const rankText = row.addText(String(rank))
      rankText.font = Font.mediumSystemFont(9)
      rankText.textColor = dimWhite
      row.addSpacer(3)
    }

    const abbrText = row.addText(abbr)
    abbrText.font = Font.regularSystemFont(13)
    abbrText.textColor = Color.white()

    row.addSpacer()

    if (score !== null) {
      const scoreText = row.addText(String(score))
      scoreText.font = Font.lightSystemFont(12)
      scoreText.textColor = dimWhite
    }
  }

  const showScores = game.state !== "pre"
  addTeamRow(widget, awayLogoImg, game.awayAbbr, game.awayRank, showScores ? game.awayScore : null)
  widget.addSpacer(1)
  addTeamRow(widget, homeLogoImg, game.homeAbbr, game.homeRank, showScores ? game.homeScore : null)

  widget.addSpacer(2)

  // Footer: venue/status/time on the left, conference tag right-aligned
  // under the score column — echoes the layout of the team rows above
  // (label left, number right) instead of stringing everything into one
  // dot-separated run of text.
  const timeLabel = game.state === "pre" ? formatDayTime(game.date, game.timeKnown) : game.statusDetail
  const middleLabel = game.state === "in" ? "LIVE" : game.venueLabel
  const leftParts = [middleLabel, timeLabel].filter(Boolean)

  const footerStack = widget.addStack()
  footerStack.layoutHorizontally()
  footerStack.centerAlignContent()

  const leftText = footerStack.addText(leftParts.join(" · "))
  leftText.font = Font.lightSystemFont(9)
  leftText.textColor = dimWhite
  leftText.minimumScaleFactor = 0.7
  leftText.lineLimit = 1

  footerStack.addSpacer()

  const confText = footerStack.addText(game.confLabel)
  confText.font = Font.lightSystemFont(9)
  confText.textColor = dimWhite
  confText.lineLimit = 1

  return widget
}

const widget = await createWidget()

if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  widget.presentAccessoryRectangular()
}

Script.complete()
