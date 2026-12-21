// English is the source language: every key starts here. The other languages are
// typed against this file, so a missing or extra key is a compile error.
// Keep the app name out of messages; it is a brand (APP_NAME) and not translated.

export const en = {
  app: {
    tagline: 'Steel-tip darts, scored by your phone cameras',
  },
  update: {
    ready: 'A new version is ready.',
    reload: 'Reload',
    later: 'Later',
  },
  settings: {
    language: 'Language',
  },
  setup: {
    title: 'New game',
    players: 'Players',
    playerN: 'Player {{n}}',
    addPlayer: 'Add player',
    removePlayer: 'Remove {{name}}',
    startScore: 'Start score',
    inRule: 'Start',
    outRule: 'Finish',
    in: { straight: 'Straight in', double: 'Double in' },
    out: { straight: 'Straight out', double: 'Double out', master: 'Master out' },
    start: 'Start game',
  },
  play: {
    board: 'Dartboard: tap where the dart landed. Hold and move for a magnified view.',
    average: 'Avg {{avg}}',
    upNext: '{{name}} is up',
    turnScore: '{{points}} points',
    bust: 'Bust!',
    checkout: 'Checkout!',
    checkoutRoute: '{{name}} can finish: {{route}}',
    correctHint: 'Tap the board to correct dart {{n}}',
    correctDart: 'Correct dart {{n}}',
    miss: 'Miss',
    undo: 'Undo',
    cancel: 'Cancel',
    endGame: 'End game',
    confirmEnd: 'Really end?',
  },
  dart: {
    miss: 'Miss',
    bull: 'Bull',
  },
  win: {
    title: '{{name}} wins!',
    stats_one: '{{count}} dart · Avg {{avg}}',
    stats_other: '{{count}} darts · Avg {{avg}}',
    rematch: 'Rematch',
    newGame: 'New game',
    undo: 'Undo last dart',
  },
} as const;

type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** Shape every translation must have: the same keys as English, any strings. */
export type Messages = Widen<typeof en>;
