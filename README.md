# poker-dashboard
Poker dashboard for Sivanehru family and friends


## Ideas for later (noted 28 Dec 2026, nothing built yet)

### Chip counter
- On the + screen, a chip button next to each player's Final box opens a panel with one row per chip colour. Type how many of each; the total fills in Final. Typing a final by hand still works.
- Chip colours and values are set once and remembered on that phone (no database change).
- Optional: enter how many of each colour are in play, so a miscount shows as "2 blues missing".
- Still needed: the chip colours and what each is worth.
- Counting chips from a photo is parked: it needs a paid AI service and a private server.

### Date box
- An editable date on the + screen, filled in with today's date. At the moment a game saved after midnight gets the next day's date.

### Luck tracker
Collect the hands in notes first, look at the data, then decide what (if anything) goes in the app.

**Cards:** rank then suit (`h d c s`), `T` for 10, e.g. `AhKh`, `Tc9c`.

**1. Big all-ins** (everyone, only hands that reach showdown)

    date | player cards v player cards | board when the all-in was called | rest of the board | rough pot | winner

    29/12 | A AhKh v B QsQd | preflop | 7h 2h 9c 4d Js | pot 85 | B
    29/12 | A AhKh v B QsQd | 7h 2h 9c | run 1: 4d Js, run 2: 3h 8c | pot 85 | run 1 B, run 2 A

- The board when the all-in was called matters most: the odds are worked out from it.
- Run it twice: write both run-outs and who won each. Use `split` for a tied pot.
- Note every all-in that qualifies, not just the painful ones, or everyone looks unlucky.

**2. Every hand** (Kathiir only, a one-off for one night)

    hand number | my cards | how far I got | result in £

    14 | Td9d | folded preflop | 0
    15 | AsQc | folded turn | -4.50
    16 | 8h8c | showdown | +12

- Include the folded hands: they show how good the cards were overall.
- Rough amounts are fine. If a hand is missed, skip its number so the gap is visible.
- If it was also a big all-in, log it in list 1 too and add the hand number.

**What we can work out:** each player's odds when the money went in, their expected share of the pot against what they actually won, and how good Kathiir's starting cards were compared with average.
