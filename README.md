<p align="center"><img src="public/og.jpg" alt="Umbo" width="720" /></p>

# Umbo

Umbo is a small mushroom from the fungal forest, on his way to claim back the crown.

**Play it at [playumbo.pages.dev](https://playumbo.pages.dev).** It's free, with nothing to install and no sign-up.

- There are two modes:
  1. **Normal:** lanterns can be used as checkpoints to restart from.
  2. **Gamer:** if you die, you restart the whole biome.
- Finish the game to see the Global Standings, with your current rank among other players.
- Works on both desktop and phone.

## Controls

| Action | Keys |
| --- | --- |
| Move | ← → or A D |
| Jump | Space, ↑, W or Z |
| Dash, once you have it | X or J |
| Pause | P or Esc |

## Run it locally

You need Node 22.

```sh
npm ci
npm run dev
```

`npm test` runs the fast tests, and `npm run build` makes the production build in `dist/`.

The game is written in TypeScript with three.js and Vite.

## License

[MIT](LICENSE)
