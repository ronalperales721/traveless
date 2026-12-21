import { changeBoarding, clearBoarding, queueTicket, applyResults, uuid } from './boarding-store.js';

const $ = id => document.getElementById(id);
let state = null, busy = false, stream = null, scanTimer = null, connected = navigator.onLine;
let simulatedOffline = false;
let lang = new URLSearchParams(window.location.search).get('lang') === 'en' ? 'en' : 'es';
let lastManifestHash = '';
let lastHashedId = '';

const t = (es, en) => (lang === 'es' ? es : en);
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('traveless-boarding') : null;
const message = text => { $('notice').textContent = text; };
const boardingMessage = text => { $('boarding-notice').textContent = text; };
const errorText = error =>
  error instanceof TypeError || error.name === 'TimeoutError'
    ? t('No se pudo contactar al servidor. Reintenta cuando tengas conexión.', 'Could not reach the server. Retry when back online.')
    : error.message;

function getTerminalId() {
  try {
    let id = localStorage.getItem('traveless-terminal-id');
    if (!id) {
      id = `TERMINAL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      localStorage.setItem('traveless-terminal-id', id);
    }
    return id;
  } catch {
    return 'TERMINAL-LOCAL';
  }
}

async function computeManifestHash(manifest) {
  try {
    const payload = JSON.stringify({
      departure_id: manifest.departure_id,
      starts_at: manifest.starts_at,
      ends_at: manifest.ends_at,
      tickets: manifest.tickets.map(tk => ({ c: tk.ticket_code, p: tk.passengers })),
    });
    if (crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(digest)).slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    }
  } catch {
    // Fallback below
  }
  return manifest.departure_id.slice(0, 12).replace(/-/g, '').toUpperCase();
}

function applyLanguage() {
  document.documentElement.lang = lang;
  $('nav-departures').textContent = t('Mis salidas', 'My departures');
  $('nav-departures').href = `/operador?lang=${lang}`;
  $('nav-account').textContent = t('Mi cuenta', 'My account');
  $('nav-account').href = `/cuenta?lang=${lang}`;
  $('lang-btn').textContent = lang === 'es' ? 'English' : 'Español';
  $('badge-text').textContent = t('CUADERNO OFFLINE · MUELLE TITICACA', 'OFFLINE NOTEBOOK · TITICACA PIER');
  $('page-title').textContent = t('Cuaderno de embarque', 'Boarding notebook');
  $('sim-offline-label').textContent = t('Trabajar en modo sin conexión', 'Work in offline mode');
  $('page-intro').textContent = t(
    'Un solo dispositivo por salida. Prepara el manifiesto con conexión antes de ir al muelle.',
    'One device per departure. Prepare the manifest online before heading to the pier.'
  );
  $('prepare-title').textContent = t('Prepara la salida', 'Prepare departure');
  $('label-departure').textContent = t('Identificador de la salida', 'Departure identifier');
  $('prepare-btn').textContent = t('Descargar y preparar', 'Download & prepare');
  $('age-help').textContent = t(
    'Se conserva hasta 24 horas después del viaje. Sin conexión no se pueden comprobar revocaciones recientes.',
    'Kept up to 24 hours after the trip. Recent revocations cannot be verified while offline.'
  );
  $('sync').textContent = t('Sincronizar pendientes', 'Sync pending events');
  $('clear-summary').textContent = t('Borrar datos de este dispositivo', 'Erase data on this device');
  $('clear-desc').textContent = t(
    'Se eliminarán el manifiesto y la cola, incluidos los embarques sin enviar. Esta acción no cierra tu sesión online.',
    'This erases the manifest and unsynced queue. Your online session remains open.'
  );
  $('clear').textContent = t('Borrar manifiesto y cola', 'Erase manifest & queue');
  $('scan-title').textContent = t('Registra el embarque', 'Record boarding');
  $('group-note').textContent = t(
    'Un ticket corresponde al grupo completo de pasajeros.',
    'One ticket covers the entire passenger group.'
  );
  $('label-ticket').textContent = t('Código del ticket', 'Ticket code');
  $('register').textContent = t('Registrar grupo', 'Record group');
  $('camera').textContent = t('Leer QR con cámara', 'Scan QR with camera');
  $('stop').textContent = t('Detener cámara', 'Stop camera');
  $('camera-help').textContent = t(
    'Compatible con BarcodeDetector y lector QR integrado (Safari/Firefox). La entrada manual siempre funciona sin cámara.',
    'Supports BarcodeDetector and built-in QR decoder (Safari/Firefox). Manual entry always works without camera.'
  );
  $('manifest-heading').textContent = t('Manifiesto guardado', 'Saved manifest');
  $('page-footer').textContent = t(
    'Traveless · Lago Titicaca, Perú · Control de embarque lacustre.',
    'Traveless · Lake Titicaca, Peru · Lake boarding control.'
  );
}

async function request(url, options = {}) {
  if (simulatedOffline) {
    connected = false;
    throw new TypeError('Simulated offline mode');
  }
  try {
    const response = await fetch(url, options);
    connected = true;
    return response;
  } catch (error) {
    connected = false;
    throw error;
  }
}

function stopCamera() {
  clearTimeout(scanTimer);
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  $('video').srcObject = null;
  $('video').hidden = true;
  $('stop').hidden = true;
}

function updateCapacityMeter(manifest) {
  if (!manifest) {
    $('boarded-label').textContent = t('Embarcados a bordo: 0 / 0 pasajeros', 'Boarded on vessel: 0 / 0 passengers');
    $('capacity-pct').textContent = t('Aforo Seguro: 0%', 'Safe Capacity: 0%');
    $('capacity-pct').classList.remove('warn');
    $('capacity-bar').setAttribute('aria-valuenow', '0');
    $('capacity-fill').style.width = '0%';
    return;
  }
  const queuedCodes = new Set(state.queue.map(e => e.ticket_code));
  const totalExpected = manifest.tickets.reduce((sum, tk) => sum + tk.passengers, 0);
  const boardedPax = manifest.tickets.reduce(
    (sum, tk) => sum + (tk.boarded_at || queuedCodes.has(tk.ticket_code) ? tk.passengers : 0),
    0
  );
  const capacityBase = Number.isInteger(manifest.capacity) && manifest.capacity > 0
    ? manifest.capacity
    : Math.max(totalExpected, 1);
  const pct = Math.min(100, Math.round((boardedPax / capacityBase) * 100));
  $('boarded-label').textContent = t(
    `Embarcados a bordo: ${boardedPax} / ${capacityBase} pasajeros (${totalExpected} con ticket)`,
    `Boarded on vessel: ${boardedPax} / ${capacityBase} passengers (${totalExpected} ticketed)`
  );
  $('capacity-pct').textContent = t(`Aforo Seguro: ${pct}%`, `Safe Capacity: ${pct}%`);
  $('capacity-pct').classList.toggle('warn', pct >= 90);
  $('capacity-bar').setAttribute('aria-valuenow', String(pct));
  $('capacity-fill').style.width = `${pct}%`;
}

function render() {
  $('device-id').textContent = getTerminalId();
  $('connection').textContent = simulatedOffline
    ? t('Modo sin conexión activo · guardado local', 'Offline mode active · local storage')
    : connected
    ? t('Red disponible · verificación al sincronizar', 'Network available · verified on sync')
    : t('Sin conexión al servidor · guardado local', 'Offline from server · saved locally');
  $('connection').classList.toggle('offline-badge', !connected || simulatedOffline);

  const available = !!state && !state.blocked;
  $('register').disabled = busy || !available;
  $('camera').disabled = busy || !available;
  $('sync').disabled = busy || !available || !state?.queue.length;
  $('prepare').querySelector('button').disabled = busy;
  $('pending').textContent = `${state?.queue.length ?? 0} ${t('pendientes de sincronizar', 'pending sync')}`;
  $('sync-error').textContent = state?.error ?? '';
  $('tickets').replaceChildren();

  if (!available) {
    stopCamera();
    $('manifest-hash').textContent = t('SIN MANIFIESTO', 'NO MANIFEST');
    $('route-meta').textContent = '';
    $('age').textContent = t('Todavía no hay un manifiesto habilitado.', 'No active manifest yet.');
    $('summary').textContent = t(
      'Conéctate e inicia sesión como operador para preparar o recuperar tu salida.',
      'Connect and sign in as an operator to prepare or recover your departure.'
    );
    updateCapacityMeter(null);
    return;
  }

  const manifest = state.manifest;
  $('departure').value = manifest.departure_id;
  if (lastHashedId !== `${manifest.departure_id}:${manifest.downloaded_at}`) {
    lastHashedId = `${manifest.departure_id}:${manifest.downloaded_at}`;
    void computeManifestHash(manifest).then(h => {
      lastManifestHash = h;
      $('manifest-hash').textContent = h;
    });
  } else if (lastManifestHash) {
    $('manifest-hash').textContent = lastManifestHash;
  }

  $('route-meta').textContent = manifest.boat_name
    ? `${manifest.destination_name ?? ''} · ${manifest.boat_name}`.trim()
    : '';
  const locale = lang === 'es' ? 'es-PE' : 'en-GB';
  const ageMin = Math.max(0, Math.floor((Date.now() - Date.parse(manifest.downloaded_at)) / 60000));
  $('age').textContent = t(
    `Descargado ${new Date(manifest.downloaded_at).toLocaleString(locale)}. Antigüedad: ${ageMin} min. Fin del viaje: ${new Date(manifest.ends_at).toLocaleString(locale)}.`,
    `Downloaded ${new Date(manifest.downloaded_at).toLocaleString(locale)}. Age: ${ageMin} min. Trip ends: ${new Date(manifest.ends_at).toLocaleString(locale)}.`
  );
  $('summary').textContent = t(
    `${manifest.tickets.length} ${manifest.tickets.length === 1 ? 'grupo' : 'grupos'} · ${manifest.tickets.reduce((sum, tk) => sum + tk.passengers, 0)} pasajeros confirmados.`,
    `${manifest.tickets.length} ${manifest.tickets.length === 1 ? 'group' : 'groups'} · ${manifest.tickets.reduce((sum, tk) => sum + tk.passengers, 0)} confirmed passengers.`
  );
  updateCapacityMeter(manifest);

  for (const ticket of manifest.tickets) {
    const li = document.createElement('li');
    const title = document.createElement('strong');
    const detail = document.createElement('span');
    const pending = state.queue.some(e => e.ticket_code === ticket.ticket_code);
    title.textContent = `${ticket.passengers} ${t('pasajeros', 'passengers')} · ${
      ticket.boarded_at
        ? t('Sincronizado', 'Synced')
        : pending
        ? t('Pendiente de envío', 'Pending upload')
        : t('Por embarcar', 'Awaiting boarding')
    }`;
    detail.textContent = ticket.ticket_code;
    li.append(title, detail);
    $('tickets').append(li);
  }
}

async function refresh() {
  state = await changeBoarding(s => s);
  render();
}

async function session() {
  const response = await request('/api/embarque-sesion', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      state = await changeBoarding(s =>
        s
          ? {
              ...s,
              blocked: true,
              error: t(
                'Acceso no autorizado. La cola se conserva; entra con el operador original y reintenta.',
                'Unauthorized. Queue preserved; sign in with the original operator and retry.'
              ),
            }
          : null
      );
      render();
    }
    throw new Error(
      response.status === 401 || response.status === 403
        ? t('Inicia sesión como operador en «Mi cuenta».', 'Sign in as an operator in “My account”.')
        : t('No se pudo verificar la sesión. Reintenta con conexión.', 'Could not verify session. Retry when online.')
    );
  }
  const data = await response.json();
  if (!uuid.test(data.operator_id)) throw new Error(t('Sesión no válida.', 'Invalid session.'));
  state = await changeBoarding(s => (s && s.owner !== data.operator_id ? null : s ? { ...s, blocked: false } : null));
  return data.operator_id;
}

async function prepareShell() {
  if (!isSecureContext || !('serviceWorker' in navigator)) {
    throw new Error(
      t(
        'La preparación offline requiere HTTPS o localhost y Service Worker.',
        'Offline preparation requires HTTPS or localhost and Service Worker.'
      )
    );
  }
  await navigator.serviceWorker.register('/embarque-sw.js');
  await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error(t('No se pudo preparar la pantalla offline. Reintenta.', 'Could not prepare offline shell. Retry.'))),
        15000
      )
    ),
  ]);
}

$('prepare').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const departure = $('departure').value.trim();
  busy = true;
  render();
  try {
    if (!uuid.test(departure)) throw new Error(t('Introduce un UUID de salida válido.', 'Enter a valid departure UUID.'));
    let epoch;
    await changeBoarding((s, e) => {
      epoch = e;
      return s;
    });
    const owner = await session();
    await prepareShell();
    const response = await request(`/api/manifiesto?departure_id=${encodeURIComponent(departure)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      throw new Error(
        t(
          'No se pudo descargar esa salida. Comprueba el identificador, tus permisos y la conexión.',
          'Could not download that departure. Check the ID, permissions and connection.'
        )
      );
    }
    const { manifest } = await response.json();
    if (
      manifest.departure_id !== departure.toLowerCase() ||
      manifest.schema_version !== 1 ||
      !Array.isArray(manifest.tickets) ||
      !Number.isFinite(Date.parse(manifest.ends_at)) ||
      Date.now() >= Date.parse(manifest.ends_at) + 86400000
    ) {
      throw new Error(t('El manifiesto no es válido o ha vencido.', 'Manifest is invalid or expired.'));
    }
    state = await changeBoarding(old => {
      if (old?.queue.length) {
        throw new Error(
          t(
            'Sincroniza los pendientes antes de descargar otro manifiesto.',
            'Sync pending events before downloading another manifest.'
          )
        );
      }
      return { id: crypto.randomUUID(), owner, manifest, queue: [], error: '', blocked: false };
    }, epoch);
    message(
      t(
        'Salida preparada. Puedes desconectarte y volver a abrir esta pantalla. No cambies de dispositivo.',
        'Departure prepared. You can go offline and reopen this screen. Stay on this device.'
      )
    );
    if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
  } catch (error) {
    message(errorText(error));
  } finally {
    busy = false;
    render();
  }
});

async function register(code) {
  const active = state?.id;
  state = await changeBoarding(s => {
    if (!s || s.id !== active || s.blocked) {
      throw new Error(t('El manifiesto cambió. Vuelve a prepararlo.', 'Manifest changed. Prepare it again.'));
    }
    return queueTicket(s, code.trim());
  });
  render();
  boardingMessage(
    t(
      'Grupo registrado en este dispositivo. Pendiente hasta confirmar la sincronización.',
      'Group recorded on this device. Pending server sync confirmation.'
    )
  );
  $('ticket').value = '';
  if (navigator.onLine && !simulatedOffline) void sync();
}

$('boarding').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  try {
    await register($('ticket').value);
  } catch (error) {
    boardingMessage(error.message);
  }
});

async function sync() {
  if (busy) return;
  busy = true;
  render();
  let active = state?.id;
  try {
    const owner = await session();
    await refresh();
    active = state?.id;
    if (!state || state.owner !== owner) return;
    while (state.queue.length) {
      const batch = state.queue.slice(0, 100);
      const response = await request('/api/embarques', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ departure_id: state.manifest.departure_id, events: batch }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        throw new Error(
          t(
            `No se pudo sincronizar (${response.status}). La cola se conserva. Revisa la sesión y la salida antes de reintentar.`,
            `Sync failed (${response.status}). Queue preserved. Check session and departure before retrying.`
          )
        );
      }
      const { results } = await response.json();
      if (
        !Array.isArray(results) ||
        results.length !== batch.length ||
        !batch.every(e => results.some(r => r.event_id === e.event_id && r.ticket_code === e.ticket_code))
      ) {
        throw new Error(t('Respuesta incompleta. Reintenta; la cola se conserva.', 'Incomplete response. Retry; queue preserved.'));
      }
      state = await changeBoarding(s => {
        if (!s || s.id !== active) {
          throw new Error(t('Los datos locales cambiaron durante la sincronización.', 'Local data changed during sync.'));
        }
        return applyResults(s, results.filter(r => s.queue.some(e => e.event_id === r.event_id)));
      });
    }
    message(t('Todos los embarques guardados están sincronizados.', 'All saved boardings are synced.'));
    boardingMessage(t('Todos los embarques guardados están sincronizados.', 'All saved boardings are synced.'));
  } catch (error) {
    if (active) {
      state = await changeBoarding(s => (s?.id === active ? { ...s, error: errorText(error) } : s)).catch(() => state);
    }
    message(errorText(error));
    boardingMessage(errorText(error));
  } finally {
    busy = false;
    render();
  }
}

$('sync').addEventListener('click', () => void sync());

$('clear').addEventListener('click', async () => {
  if (
    !confirm(
      t(
        '¿Borrar el manifiesto y todos los pendientes de este dispositivo? Los pendientes sin sincronizar se perderán.',
        'Erase manifest and all pending events on this device? Unsynced boardings will be lost.'
      )
    )
  ) {
    return;
  }
  try {
    await clearBoarding();
    state = null;
    lastHashedId = '';
    lastManifestHash = '';
    render();
    message(t('Datos locales borrados. Tu sesión online sigue abierta.', 'Local data erased. Your online session remains open.'));
  } catch (error) {
    message(error.message);
  }
});

$('stop').addEventListener('click', stopCamera);

// RF-27: Multiplatform QR scanner — BarcodeDetector with automatic jsQR canvas fallback for Safari/iOS/Firefox
$('camera').addEventListener('click', async () => {
  stopCamera();
  const active = state?.id;
  try {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error(t('La cámara requiere HTTPS o localhost. Usa el código manual.', 'Camera requires HTTPS or localhost. Use manual code.'));
    }
    let detector = null;
    if (globalThis.BarcodeDetector) {
      try {
        const formats = await globalThis.BarcodeDetector.getSupportedFormats();
        if (formats.includes('qr_code')) {
          detector = new globalThis.BarcodeDetector({ formats: ['qr_code'] });
        }
      } catch {
        detector = null;
      }
    }
    const useJsQr = !detector && typeof globalThis.jsQR === 'function';
    if (!detector && !useJsQr) {
      throw new Error(t('Este navegador no admite lectura QR. Usa el código manual.', 'This browser cannot decode QR codes. Use manual entry.'));
    }

    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    if (state?.id !== active || state?.blocked) {
      stopCamera();
      return;
    }
    const video = $('video');
    video.srcObject = stream;
    video.hidden = false;
    $('stop').hidden = false;
    await video.play();

    const canvas = useJsQr ? document.createElement('canvas') : null;
    const ctx = canvas ? canvas.getContext('2d', { willReadFrequently: true }) : null;

    const scan = async () => {
      if (!stream) return;
      try {
        if (detector) {
          const codes = await detector.detect(video);
          if (codes.length) {
            stopCamera();
            await register(codes[0].rawValue);
            return;
          }
        } else if (canvas && ctx && video.readyState >= 2 && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = globalThis.jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
          if (decoded?.data) {
            stopCamera();
            await register(decoded.data);
            return;
          }
        }
        scanTimer = setTimeout(scan, 350);
      } catch (error) {
        stopCamera();
        boardingMessage(error.message);
      }
    };
    void scan();
  } catch {
    stopCamera();
    boardingMessage(
      t(
        'Cámara no disponible o permiso denegado. Usa el código manual o reintenta.',
        'Camera unavailable or permission denied. Use manual code or retry.'
      )
    );
  }
});

$('sim-offline').addEventListener('change', event => {
  simulatedOffline = event.target.checked;
  connected = !simulatedOffline && navigator.onLine;
  render();
  if (simulatedOffline) {
    message(
      t(
        'Modo sin conexión activo. Los embarques se guardan localmente hasta volver a conectarte.',
        'Offline mode active. Boardings are stored locally until you reconnect.'
      )
    );
  } else if (navigator.onLine && state?.queue?.length) {
    void sync();
  }
});

$('lang-btn').addEventListener('click', () => {
  lang = lang === 'es' ? 'en' : 'es';
  applyLanguage();
  render();
});

channel?.addEventListener('message', () => {
  state = null;
  stopCamera();
  render();
  message(t('Datos locales borrados desde otra pantalla.', 'Local data cleared from another tab.'));
});

window.addEventListener('pagehide', stopCamera);
window.addEventListener('offline', () => {
  connected = false;
  render();
});
window.addEventListener('online', () => {
  if (!simulatedOffline) void sync();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCamera();
  else void start();
});

async function start() {
  try {
    if (navigator.onLine && !simulatedOffline) await session();
    await refresh();
    message(
      state
        ? t('Manifiesto recuperado. Revisa su antigüedad y HASH antes de embarcar.', 'Manifest recovered. Check its age and HASH before boarding.')
        : t('Prepara una salida para empezar. Los manifiestos vencidos se eliminan al abrir.', 'Prepare a departure to start. Expired manifests are purged on open.')
    );
  } catch (error) {
    try {
      await refresh();
    } catch {
      state = null;
      render();
    }
    message(
      `${errorText(error)}${
        state && !state.blocked
          ? t(' Puedes registrar con el manifiesto local; los envíos quedan pendientes.', ' You can record using the local manifest; uploads stay queued.')
          : ''
      }`
    );
  }
}

applyLanguage();
setInterval(() => {
  if (!busy) void refresh().catch(error => message(error.message));
}, 60000);
void start();
if (isSecureContext && 'serviceWorker' in navigator && navigator.onLine) {
  void navigator.serviceWorker.register('/embarque-sw.js').catch(() => {});
}
