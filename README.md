# Uno Chess

Chess where a card decides your turn. Each turn you draw from a shuffled Uno-style deck:

| Card | Effect |
| --- | --- |
| 0–9 | Make exactly that many moves, with any pieces (0 passes). If you run out of legal moves, the turn ends. |
| Skip | Your turn is skipped. |
| Reverse | Sides swap: white becomes black and vice versa. The board turns around. |
| +2 / +4 | Put up to 2 / 4 of your captured pieces back on any empty square (pawns not on the first or last rank). |
| Wild (off by default) | Choose 1 to N moves. |

Check doesn't exist. You win by capturing the king.

The host can turn any card on or off and change how many of each are in the deck. Defaults use real Uno counts (108 cards), with 6–9 and plain Wild switched off. Sides can be host-white, host-black or random. Anyone with the code or link can watch.

## Run locally

```bash
npm install
npm run dev
```

Without Supabase variables the app keeps games in memory, so two browser windows on your machine can play each other. Games disappear when the server restarts.

`npx tsx scripts/simulate.ts` plays 300 random games through the rules engine as a smoke test.

## Deploy (Vercel + Supabase)

1. Create a Supabase project. Run `supabase/migrations/20261206000000_games.sql` in the SQL editor (or `supabase link` then `supabase db push`).
2. Import this repo into Vercel and set the three variables from `.env.example`: the project URL, the publishable key (`sb_publishable_…`) and the secret key (`sb_secret_…`).
3. Deploy.

How it fits together:

- All rules run on the server in `app/api/games/*` (`lib/game.ts`, `lib/chess.ts`). Clients send actions; the server validates them.
- `games` holds the public state and is readable by anyone, which is what spectators and Realtime use.
- `game_secrets` holds deck order and player tokens. It has no RLS policies, so only the server's secret key can read it. Nobody can peek at the next card.
- Writes are version-checked (`update_game` function) so two requests can't clobber each other.
- Browsers get updates through Supabase Realtime, with a slow poll as backup.
- Players are identified by a random token saved in `localStorage`, so refreshing keeps your seat. There are no accounts.
- If a player loses their seat (closed a private window, switched device), anyone without a seat sees "Rejoin as <name>" while that player is disconnected. Rejoining gives a new token and the old one stops working.

## Credits

Chess pieces: Cburnett set by Colin M.L. Burnett (Wikimedia Commons, BSD/GPL/GFDL), via the MIT-licensed `react-chessboard` package. See `lib/pieceArt.ts`.
