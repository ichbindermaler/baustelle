// Service Worker - macht die Seite auf Android installierbar und nimmt
// die Nachfragen von "Mein Tag" entgegen.
// Kein echtes Offline-Caching, damit niemand aus Versehen eine alte
// Version der Seite ausgeliefert bekommt, obwohl online eine neue steht.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {}); // leer, aber nötig für die Install-Erkennung

// ===== Mein Tag: "Stimmt das?" =====
// Die Push kommt ohne Inhalt. Um welchen Ort es geht, wird direkt beim eigenen Server geholt.
const MEINTAG = 'https://n8n.ichbindeinmaler.de/webhook/meintag';
const SEITE = 'tagesrueckblick.html';

async function meintag(body){
  const c = await caches.open('mein-tag'), z = await c.match('zugang');
  if (!z) throw new Error('kein Zugang');
  body.token = await z.text();
  const r = await fetch(MEINTAG, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

self.addEventListener('push', (e) => e.waitUntil((async () => {
  let titel = 'Mein Tag: kurz bestätigen?', text = 'Es gibt einen neuen Vorschlag für deinen Tag.', ids = [];
  try {
    const gestern = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const a = await meintag({ aktion: 'standort_laden', von: gestern });
    const v = (a.ereignisse || []).filter(x => x.grund === 'vorschlag').sort((x, y) => new Date(y.zeitpunkt) - new Date(x.zeitpunkt))[0];
    if (v) {
      const uhr = new Date(v.zeitpunkt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      titel = v.ereignis === 'enter' ? 'Bist du angekommen?' : 'Bist du weggefahren?';
      text = v.baustelle_text + ', ' + uhr + ' Uhr. Stimmt das?';
      ids = [v.Id];
    }
  } catch (err) { /* ohne Netz bleibt der allgemeine Text */ }
  await self.registration.showNotification(titel, {
    body: text, tag: 'mein-tag', renotify: true, icon: 'mitteilung-192.png', badge: 'mitteilung-badge.png', data: { ids },
    actions: ids.length ? [{ action: 'ja', title: 'Stimmt' }, { action: 'nein', title: 'Stimmt nicht' }] : []
  });
})()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const ids = (e.notification.data && e.notification.data.ids) || [];
  e.waitUntil((async () => {
    if (e.action && ids.length) {
      try { await meintag({ aktion: 'vorschlag_antworten', ids, stimmt: e.action === 'ja' }); return; }
      catch (err) { /* hat nicht geklappt: Seite öffnen, dort steht der Vorschlag noch */ }
    }
    const offen = (await self.clients.matchAll({ type: 'window' })).find(c => c.url.indexOf(SEITE) >= 0);
    if (offen) return offen.focus();
    return self.clients.openWindow(SEITE);
  })());
});
