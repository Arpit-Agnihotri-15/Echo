# Playtest checklist (needs real Reddit accounts)

Automated tests cover the server logic. These checks need a live subreddit and, for the
multiplayer ones, two or three accounts. Tick them off in `r/ec__ho_dev` while `npm run dev` runs.

## Setup
- [ ] `npx devvit login`, then `npm run dev`.
- [ ] Moderator account: menu has Create Echo room now, Create Echo test room, Hide an Echo ghost,
      Reset Echo ghost pool.
- [ ] Create test rooms 1, 6, 7, 8 and 9 (one each) so you can play every room.

## One account (Room 1)
- [ ] Splash shows the room and "0 echoes so far" on a fresh post (archive echoes are not counted).
- [ ] Attempt 1 with no ghost: you cannot get through the door. Result screen appears.
- [ ] Attempt 2 with an archive echo: door opens, you escape. Score breakdown adds up.
- [ ] Walls, closed doors and spikes block or kill as expected. 60-step limit ends a run.
- [ ] Controls: keyboard, swipe, D-pad, wait.
- [ ] After attempt 3 (or Done for today) your echo is published.
- [ ] A fourth attempt is refused.
- [ ] Replay playback and the leaderboard show your score and rank.
- [ ] Copy result works. Post result as a comment works once and then shows "Posted".

## Two or three accounts (multiplayer)
- [ ] Account A plays and publishes. Account B sees A's echo in ghost select, with a trust label
      of "unknown" until it has been summoned 5 times.
- [ ] B picks A's echo plus an archive echo: assist is credited, A's legacy screen shows it next day.
- [ ] B picks a trap echo (Room 3, 5, 6 or 7): B dies, A or the archive echo is credited a betrayal.
- [ ] Up to three echoes can be selected; a fourth is refused.
- [ ] A's echo from post 1 is not offered on post 2.
- [ ] Room 9 (boss): all three Perfect archive echoes are offered even when five or more real
      echoes exist.

## Moderator
- [ ] Hide an Echo ghost: pick from the list; the ghost disappears for other players and the
      echo count drops by one.
- [ ] Reset Echo ghost pool: asks for confirmation; "No" changes nothing; "Yes" leaves only the
      archive echoes and "0 echoes so far".
- [ ] A non-moderator account does not see any of these menu items.
- [ ] Create Echo room now twice in one day opens the same post the second time.

## Community
- [ ] Briefing shows the Haunt Meter mood and escapes needed for the next one.
- [ ] Friday (or a Room 9 test post) shows the boss headline.

## Things to look for
- Slow network: does the game show an error and let you retry?
- Dark and light themes, Reddit app on Android and iOS, desktop web.
- 200% text zoom and reduced motion.
