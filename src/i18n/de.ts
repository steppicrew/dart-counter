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
    unsureHint: '? = knapp am Draht. Tippe auf den Dart, um ihn zu korrigieren.',
    miss: 'Daneben',
    undo: 'Rückgängig',
    cancel: 'Abbrechen',
    endGame: 'Spiel beenden',
    confirmEnd: 'Wirklich beenden?',
  },
  camera: {
    start: 'Treffer per Kamera zählen',
    stop: 'Kamera aus',
    realign: 'Neu ausrichten',
    boardEmpty: 'Scheibe ist leer',
    align: {
      hint: 'Stell das Handy schräg vor die leere Scheibe auf ein Stativ. Zieh jeden Punkt an den äußeren Rand des Double-Rings, auf den Draht zwischen seinen beiden Zahlen.',
      done: 'Los geht’s',
      failed: 'Scheibe nicht erkannt. Zieh die Punkte näher an die Drähte oder sorge für mehr Licht.',
    },
    status: {
      ready: 'Bereit, wirf!',
      moving: 'Bewegung …',
      takeout: 'Zieh die Darts heraus',
      blocked: 'Sicht verdeckt oder Handy bewegt',
    },
    error: {
      denied: 'Der Kamerazugriff ist gesperrt. Erlaube ihn in den Browser-Einstellungen.',
      notFound: 'Keine Kamera gefunden.',
      unsupported: 'Dieser Browser gibt die Kamera nicht frei.',
      failed: 'Die Kamera wurde unterbrochen. Versuch es noch einmal.',
    },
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
