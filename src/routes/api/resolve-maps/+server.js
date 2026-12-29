import { json } from '@sveltejs/kit';
import { resolveMapsUrl, validateMapsUrl } from '$lib/server/maps-url.js';

/**
 * Helper untuk mengekstrak latitude dan longitude dari string URL atau text koordinat
 * @param {string} text
 * @returns {{ lat: number, lng: number } | null}
 */
function extractCoordsFromUrl(text) {
  if (!text) return null;

  // Format 1: Koordinat langsung misal "-6.2088, 106.8456" atau "-6.2088,106.8456"
  const rawCoords = text.match(/^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/);
  if (rawCoords) {
    const lat = parseFloat(rawCoords[1]);
    const lng = parseFloat(rawCoords[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }

  // Format 2: Google Maps data parameter !3d(lat)!4d(lng) -> PIN TITIK LOKASI ASLI (Prioritas Utama)
  const dataCoordsLat = text.match(/!3d(-?\d+\.\d+)/);
  const dataCoordsLng = text.match(/!4d(-?\d+\.\d+)/);
  if (dataCoordsLat && dataCoordsLng) {
    const lat = parseFloat(dataCoordsLat[1]);
    const lng = parseFloat(dataCoordsLng[1]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }

  // Format 3: Link ftid / place coordinates (/place/Nama+Tempat/-6.1234,106.5678)
  const ftidCoords = text.match(/\/place\/[^/]+\/(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (ftidCoords) {
    const lat = parseFloat(ftidCoords[1]);
    const lng = parseFloat(ftidCoords[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }

  // Format 4: Query param ?q=lat,lng atau &q=lat,lng atau ?ll=lat,lng
  const queryCoords = text.match(/[?&](?:q|ll|query|center|daddr)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (queryCoords) {
    const lat = parseFloat(queryCoords[1]);
    const lng = parseFloat(queryCoords[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }

  // Format 5: URL @lat,lng misal ".../@-6.2087634,106.845599,17z/..." (Hanya sebagai fallback viewport)
  const atCoords = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atCoords) {
    const lat = parseFloat(atCoords[1]);
    const lng = parseFloat(atCoords[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }

  return null;
}

export async function POST({ request, locals }) {
  const { user, profile } = await locals.safeGetSession();
  if (!user || !profile || !profile.is_active || !['administrator', 'admin_hr'].includes(profile.role)) {
    return json({ success: false, message: 'Akses ditolak.' }, { status: 403 });
  }

  try {
    const { url } = await request.json();
    const inputUrl = String(url || '').trim();

    if (!inputUrl) {
      return json({ success: false, message: 'URL atau teks koordinat tidak boleh kosong.' }, { status: 400 });
    }

    // URL inputs must use the allowlist even when coordinates can be parsed directly.
    if (!/^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/.test(inputUrl)) {
      try { validateMapsUrl(inputUrl); }
      catch { return json({ success: false, message: 'Tautan harus menggunakan domain Google Maps yang diizinkan.' }, { status: 400 }); }
    }
    // 1. Coba parse langsung jika sudah berupa URL panjang atau format koordinat
    let coords = extractCoordsFromUrl(inputUrl);
    if (coords) {
      return json({ success: true, ...coords });
    }

    // 2. Jika merupakan URL shortlink seperti maps.app.goo.gl / goo.gl/maps, follow redirect
    if (inputUrl.startsWith('http://') || inputUrl.startsWith('https://')) {
      try {
        const response = await resolveMapsUrl(inputUrl, { extractCoords: extractCoordsFromUrl });

        const finalUrl = response.url;
        coords = extractCoordsFromUrl(finalUrl);

        if (coords) {
          return json({ success: true, ...coords, resolvedUrl: finalUrl });
        }

        // Coba cari di body jika URL tidak mencantumkan di path tapi ada di meta/content
        const html = response.html;
        coords = extractCoordsFromUrl(html);
        if (coords) {
          return json({ success: true, ...coords });
        }
      } catch (fetchErr) {
        console.warn('Gagal memproses tautan Google Maps.');
      }
    }

    return json(
      {
        success: false,
        message: 'Gagal mengekstrak koordinat dari link Google Maps yang diberikan. Pastikan tautan valid.'
      },
      { status: 400 }
    );
  } catch (err) {
    return json({ success: false, message: 'Terjadi kesalahan pada server saat memproses tautan.' }, { status: 500 });
  }
}
