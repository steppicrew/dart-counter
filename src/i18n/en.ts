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
    unsureHint: '? = close to a wire. Tap the dart to correct it.',
    miss: 'Miss',
    undo: 'Undo',
    cancel: 'Cancel',
    boardCleared: 'Darts are out, next player',
    restMissed: 'Turn over, remaining darts missed',
    endGame: 'End game',
    confirmEnd: 'Really end?',
  },
  camera: {
    start: 'Score darts by camera',
    stop: 'Camera off',
    realign: 'Realign',
    boardEmpty: 'Board is empty',
    align: {
      hint: 'Put the phone on a stand, at an angle to the empty board. Drag each point to the outer edge of the double ring, onto the wire between its two numbers.',
      done: 'Start',
      failed: 'Board not recognised. Move the points closer to the wires, or add light.',
    },
    status: {
      ready: 'Ready, throw!',
      moving: 'Movement…',
      takeout: 'Pull out the darts',
      blocked: 'View blocked, or the phone was moved',
    },
    error: {
      denied: 'Camera access is blocked. Allow it in the browser settings.',
      notFound: 'No camera found.',
      unsupported: 'This browser gives no access to the camera.',
      failed: 'The camera stopped working. Try again.',
    },
  },
  link: {
    add: 'Connect another phone as a camera',
    network: 'Both phones must be on the same Wi-Fi, or one on the other’s hotspot. Internet is not needed during play. iPhone and Android work together.',
    placement: 'Best results: the cameras about 90° apart, for example one to the side and one below the board. Not exactly opposite each other.',
    next: 'Next',
    showOffer: '1. Scan this code with the other phone’s camera app and open the link. It then shows a code of its own.',
    scanAnswer: '2. Scan its code',
    scanHint: 'Point this phone at the code on the other phone.',
    back: 'Show my code again',
    connecting: 'Connecting…',
    failed: 'No connection. Check that both phones are on the same Wi-Fi or hotspot. Some guest networks keep devices apart.',
    retry: 'Try again',
    qr: 'QR code for pairing',
    cameraN: 'Camera {{n}}',
    remove: 'Disconnect camera {{n}}',
    state: {
      off: 'Camera off',
      align: 'Being aligned',
      paused: 'Paused',
      moving: 'Movement…',
      ready: 'Ready',
      blocked: 'View blocked or moved',
      lost: 'Connection lost',
    },
  },
  join: {
    title: 'Use this phone as a camera',
    intro: 'This phone watches the board and sends its hits to the phone that keeps score.',
    allow: 'Allow camera and connect',
    scan: 'Scan the main phone’s code',
    scanHint: 'On the main phone tap “Connect another phone as a camera”, then point this phone at the code.',
    showAnswer: 'Now scan this code with the main phone.',
    connected: 'Connected to the main phone',
    lost: 'Connection lost. Come closer, or scan a new code.',
    leave: 'Leave',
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
