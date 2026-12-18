# Random Game — Lock Screen Widget

An iPhone lock screen widget ([Scriptable](https://scriptable.app)) that shows one random
football game: the NFL plus Power 4 college football (ACC, Big Ten, Big 12, SEC).

| Upcoming bowl game | Live playoff game |
|---|---|
| ![Upcoming bowl game: CIN vs ALA, Tampa, Fri 2:30 PM, tagged Bowl](images/bowl-upcoming.png) | ![Live playoff game: BOIS vs TEX, 0-0, 12:34 in the 3rd, tagged CFP](images/cfp-live.png) |

Each row is a team's logo, rank (if ranked), abbreviation and score. The footer is the city and kickoff time (or the live clock or "Final"), then a tag on the right. Scores appear once a game starts.

## Install

1. Install **Scriptable** from the App Store.
2. In Scriptable tap **+**, paste the contents of [`random-game.js`](random-game.js), and name it (e.g. *Random Game*).
3. Long-press the lock screen → **Customize** → **Lock Screen** → add a **Scriptable** widget in the rectangular slot.
4. Tap the widget, set **Script** to *Random Game*.

Tap the script in the Scriptable app to preview it.

## How it picks a game

The first step that has any games wins, and one of its games is chosen at random:

1. **Live** games, NFL or college.
2. **Today's** games, upcoming or final (finals stay until midnight). On Mondays with an NFL game, Sunday's NFL finals are included too.
3. Nothing today: games in the **next 6 days**.
4. Nothing coming up: the latest day of **finals** in the past 6 days.

In steps 3 and 4 the weekday only breaks ties: NFL first on Sunday, Monday and Thursday, college first otherwise.

## Footer tag

| Tag | Meaning |
|---|---|
| ACC, Big Ten, Big 12, SEC | Conference game, including conference title games |
| OOC | Non-conference game |
| CFP | College Football Playoff |
| Bowl | Other bowl game |
| NFL | NFL game |

A kickoff time ESPN hasn't announced shows as `TBD`. If every request fails the widget says "Can't reach ESPN"; if there are simply no games, "No games found".

## Things to know

- **Refresh:** the script asks iOS to reload in about 5 minutes, but iOS decides when the widget actually runs. Each run picks a new random game. There is no way to force a refresh on every unlock.
- **Tint:** on the lock screen iOS draws widgets in one color, so team logos show as silhouettes.
- **Data:** games come from ESPN's unofficial public scoreboard feed, which has no published terms and can change or break without notice. Personal use only. Logos and team names belong to ESPN and the teams.
- **Bowl and playoff games** appear once ESPN has named a Power 4 team in them. Notre Dame appears only when playing a Power 4 team.
- **Time zones:** tested in US Eastern time. An unannounced kickoff time can land on the previous day elsewhere.

## Development

`dev/` has a browser test page that fakes Scriptable's APIs; see [`dev/README.md`](dev/README.md).

## License

[MIT](LICENSE)
