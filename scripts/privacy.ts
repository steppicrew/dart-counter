// Writes the public privacy policy, public/privacy/{index,de}.html, from the texts below and
// the contact in .env. GitHub Pages serves it; Play and the app link to it.
//
//   pnpm privacy
//
// Change UPDATED with every change of meaning. Both languages must say the same.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { env, root } from './env.ts';

const UPDATED = '2026-12-28';
const ISSUES = 'https://github.com/steppicrew/dart-counter/issues';
const GOOGLE = 'https://policies.google.com/privacy';
const GITHUB = 'https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement';

const mail = env('CONTACT_EMAIL');
const link = (url: string, text: string) => `<a href="${url}">${text}</a>`;
const contact = link(`mailto:${mail}`, mail);

interface Policy {
  title: string;
  updated: string;
  intro: string;
  sections: [heading: string, ...paragraphs: string[]][];
}

const en: Policy = {
  title: 'Privacy policy',
  updated: 'Last updated',
  intro: 'Doublecheck scores darts with phone cameras. It works on your devices: there is no account, no server of ours, no advertising and no analytics or tracking. This policy covers the Android app and the web version.',
  sections: [
    ['Camera', 'With your permission, the app uses the camera to watch the dartboard and to scan the QR codes that connect your devices. The pictures are evaluated on the device itself, moment by moment. They are not stored and not sent to the internet. Only when you look at a camera’s picture on another of your own connected devices does the camera send it directly there, for as long as you look. The app does not record sound.'],
    ['Recordings, only if you start one', 'To help find scoring errors, you can record the camera’s picture, up to three minutes. The recording stays on your device until you share, save or discard it. It goes only where you send it. Remember that it shows whatever the camera sees. The Android app keeps a temporary copy of a file you share in its private storage. The next file you share replaces it.'],
    ['What is stored on your device', 'The current game with the player names you enter, the last alignment of the camera, your language and colours, the name you give the device and a random number by which your other devices recognise it, in the Android app whether your subscription is active, on the web a pass if you were given one, and a text log. The log says what the cameras detected, what was counted and corrected, and technical details of connections between your devices, such as shortened network addresses. It holds no pictures and no player names, and it is limited to the last 3000 lines. It leaves your device only if you tap “Share log”. In the Android app, backup to the cloud is switched off.'],
    ['Connections between your devices', 'If you connect several phones or a tablet, they talk to each other directly and encrypted, over your own Wi-Fi or hotspot. They exchange detected darts, scores, player names, the names of the devices, settings, whether one of them has a subscription, log lines and, when you ask for them, camera pictures. To find each other, they pass their local network addresses in the QR code. No server is involved. This is what the Android app needs network access for.'],
    ['Subscription in the Android app', `Automatic scoring in the Android app is a subscription bought through Google Play. Google handles payment, account and receipts under ${link(GOOGLE, 'Google’s privacy policy')}. The app asks the Play Store app on your device only whether there is an active subscription and what the plans cost. We never see your payment details. As the seller, we can see orders in the Google Play Console, with an order number, date, price and country.`],
    ['Web version', `The web version is hosted by GitHub Pages. When you load it, GitHub processes technically necessary connection data such as your IP address, under ${link(GITHUB, 'GitHub’s privacy statement')}. After that it works offline and stores its data only in your browser.`],
    ['No sharing', 'We don’t receive your data and so can’t share or sell it. If you send us a log or a recording yourself, we use it only to find the error and then delete it.'],
    ['Deleting your data', 'Uninstall the app or clear its storage in Android’s settings. For the web version, delete the site’s data in your browser. That removes everything. You cancel a subscription separately, in Google Play. Uninstalling the app does not end it.'],
    ['Changes', 'If the app ever handles your data differently, it will say so here first, with a new date.'],
    ['Contact', `Questions about privacy: ${contact}. You can also report problems ${link(ISSUES, 'on GitHub')}, but what you write there is public.`],
  ],
};

const de: Policy = {
  title: 'Datenschutzerklärung',
  updated: 'Stand',
  intro: 'Doublecheck zählt Darts mit Handykameras. Das geschieht auf deinen Geräten: Es gibt kein Konto, keinen Server von uns, keine Werbung und keine Analyse oder Verfolgung. Diese Erklärung gilt für die Android-App und die Web-Version.',
  sections: [
    ['Kamera', 'Mit deiner Erlaubnis nutzt die App die Kamera, um die Dartscheibe zu beobachten und die QR-Codes zu lesen, die deine Geräte verbinden. Die Bilder werden laufend auf dem Gerät selbst ausgewertet. Sie werden nicht gespeichert und nicht ins Internet geschickt. Nur wenn du auf einem deiner eigenen verbundenen Geräte das Bild einer Kamera ansiehst, schickt sie es direkt dorthin, solange du es ansiehst. Ton nimmt die App nicht auf.'],
    ['Aufnahmen, nur wenn du eine startest', 'Um Zählfehler zu finden, kannst du das Kamerabild aufnehmen, höchstens drei Minuten lang. Die Aufnahme bleibt auf deinem Gerät, bis du sie teilst, speicherst oder verwirfst. Sie geht nur dorthin, wohin du sie schickst. Denk daran, dass sie alles zeigt, was die Kamera sieht. Die Android-App behält von einer geteilten Datei eine vorübergehende Kopie in ihrem privaten Speicher. Die nächste geteilte Datei ersetzt sie.'],
    ['Was auf deinem Gerät gespeichert wird', 'Das laufende Spiel mit den Spielernamen, die du eingibst, die letzte Ausrichtung der Kamera, deine Sprache und Farben, der Name, den du dem Gerät gibst, und eine Zufallsnummer, an der deine anderen Geräte es wiedererkennen, in der Android-App ob dein Abo aktiv ist, im Web ein Freischaltcode, falls du einen bekommen hast, und ein Textprotokoll. Das Protokoll hält fest, was die Kameras erkannt haben, was gezählt und korrigiert wurde, und technische Angaben zu Verbindungen zwischen deinen Geräten, etwa gekürzte Netzwerkadressen. Es enthält keine Bilder und keine Spielernamen und ist auf die letzten 3000 Zeilen begrenzt. Es verlässt dein Gerät nur, wenn du auf „Protokoll teilen“ tippst. In der Android-App ist die Sicherung in die Cloud ausgeschaltet.'],
    ['Verbindungen zwischen deinen Geräten', 'Verbindest du mehrere Handys oder ein Tablet, sprechen sie direkt und verschlüsselt miteinander, über dein eigenes WLAN oder einen Hotspot. Sie tauschen erkannte Darts, Punktestände, Spielernamen, die Namen der Geräte, Einstellungen, ob eines ein Abo hat, Protokollzeilen und auf Wunsch Kamerabilder aus. Damit sie sich finden, stehen ihre lokalen Netzwerkadressen im QR-Code. Ein Server ist nicht beteiligt. Dafür braucht die Android-App den Netzwerkzugriff.'],
    ['Abo in der Android-App', `Das automatische Zählen in der Android-App ist ein Abo, das du über Google Play abschließt. Bezahlung, Konto und Belege wickelt Google ab, nach der ${link(GOOGLE, 'Datenschutzerklärung von Google')}. Die App fragt die Play-Store-App auf deinem Gerät nur, ob ein Abo aktiv ist und was die Abos kosten. Deine Zahlungsdaten sehen wir nie. Als Verkäufer sehen wir in der Google Play Console die Bestellungen mit Bestellnummer, Datum, Preis und Land.`],
    ['Web-Version', `Die Web-Version liegt bei GitHub Pages. Wenn du sie lädst, verarbeitet GitHub technisch notwendige Verbindungsdaten wie deine IP-Adresse, nach der ${link(GITHUB, 'Datenschutzerklärung von GitHub')}. Danach funktioniert sie ohne Internet und speichert ihre Daten nur in deinem Browser.`],
    ['Keine Weitergabe', 'Wir bekommen deine Daten nicht und können sie deshalb auch nicht weitergeben oder verkaufen. Schickst du uns selbst ein Protokoll oder eine Aufnahme, nutzen wir sie nur, um den Fehler zu finden, und löschen sie dann.'],
    ['Deine Daten löschen', 'Deinstalliere die App oder lösche ihren Speicher in den Android-Einstellungen. Bei der Web-Version löschst du die Daten der Website im Browser. Damit ist alles entfernt. Ein Abo kündigst du getrennt davon bei Google Play. Es endet nicht mit dem Deinstallieren.'],
    ['Änderungen', 'Sollte die App deine Daten je anders verarbeiten, steht es zuerst hier, mit neuem Datum.'],
    ['Kontakt', `Fragen zum Datenschutz: ${contact}. Probleme kannst du auch ${link(ISSUES, 'auf GitHub')} melden, aber was du dort schreibst, ist öffentlich.`],
  ],
};

const STYLE = `:root{color-scheme:dark;background:#111418;color:#e8eaed;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
body{margin:0}main{max-width:42rem;margin:0 auto;padding:24px 16px 56px}
h1{font-size:1.7rem;line-height:1.25;margin:16px 0 4px}h2{font-size:1.15rem;margin:28px 0 6px}p{margin:0 0 8px}
a{color:#81c784}.meta{color:#9aa0a6;margin-bottom:20px}`;

function page(lang: string, p: Policy, other: { lang: string; file: string; name: string }): string {
  const sections = p.sections.map(([heading, ...texts]) => `<h2>${heading}</h2>\n${texts.map((text) => `<p>${text}</p>`).join('\n')}`);
  return `<!doctype html>
<!-- Generated by scripts/privacy.ts. Edit that, not this file. -->
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Doublecheck · ${p.title}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<nav><a href="${other.file}" hreflang="${other.lang}" lang="${other.lang}">${other.name}</a></nav>
<h1>Doublecheck · ${p.title}</h1>
<p class="meta">${p.updated}: ${UPDATED}</p>
<p>${p.intro}</p>
${sections.join('\n')}
</main>
</body>
</html>
`;
}

const dir = join(root, 'public/privacy');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'index.html'), page('en', en, { lang: 'de', file: 'de.html', name: 'Deutsch' }));
writeFileSync(join(dir, 'de.html'), page('de', de, { lang: 'en', file: './', name: 'English' }));
console.log(`public/privacy/: contact ${mail}, will be at ${env('PRIVACY_URL')}`);
