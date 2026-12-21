import type { Messages } from './en.ts';

// German addresses the reader as "du", never "Sie".

export const de: Messages = {
  app: {
    tagline: 'Steeldarts automatisch gezählt – per Handykamera',
  },
  update: {
    ready: 'Eine neue Version ist bereit.',
    reload: 'Neu laden',
    later: 'Später',
  },
  settings: {
    language: 'Sprache',
  },
  setup: {
    title: 'Neues Spiel',
    players: 'Spieler',
    playerN: 'Spieler {{n}}',
    addPlayer: 'Spieler hinzufügen',
    removePlayer: '{{name}} entfernen',
    startScore: 'Startpunkte',
    inRule: 'Start',
    outRule: 'Finish',
    in: { straight: 'Single In', double: 'Double In' },
    out: { straight: 'Single Out', double: 'Double Out', master: 'Master Out' },
    start: 'Spiel starten',
  },
  play: {
    board: 'Dartscheibe: Tippe, wo der Dart steckt. Halten und ziehen für eine Lupe.',
    average: 'Ø {{avg}}',
    upNext: '{{name}} ist dran',
    turnScore: '{{points}} Punkte',
    bust: 'Überworfen!',
    checkout: 'Checkout!',
    checkoutRoute: '{{name}} kann checken: {{route}}',
    correctHint: 'Tippe auf die Scheibe, um Dart {{n}} zu korrigieren',
    correctDart: 'Dart {{n}} korrigieren',
    miss: 'Daneben',
    undo: 'Rückgängig',
    cancel: 'Abbrechen',
    endGame: 'Spiel beenden',
    confirmEnd: 'Wirklich beenden?',
  },
  dart: {
    miss: 'Daneben',
    bull: 'Bull',
  },
  win: {
    title: '{{name}} gewinnt!',
    stats_one: '{{count}} Dart · Ø {{avg}}',
    stats_other: '{{count}} Darts · Ø {{avg}}',
    rematch: 'Revanche',
    newGame: 'Neues Spiel',
    undo: 'Letzten Dart zurücknehmen',
  },
};
