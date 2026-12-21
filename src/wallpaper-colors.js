// Dominant-color extraction for color search.
// Fetches a tiny JPEG thumbnail from our known image CDNs, decodes it
// with jpeg-js (pure JS) and returns the most common colors as hex.
const jpeg = require("jpeg-js");

const ALLOWED_HOSTS = new Set([
    "cdn.dbbyte.com",
    "ik.imagekit.io",
    "res.cloudinary.com"
]);

function smallThumbUrl(value, width = 56) {
    try {
        const url = new URL(String(value || ""));
        if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())) return null;
        const host = url.hostname.toLowerCase();
        if (host === "cdn.dbbyte.com") {
            url.searchParams.set("w", String(width));
            url.searchParams.set("f", "jpg");
            url.searchParams.set("q", "60");
            return url.href;
        }
        if (host === "ik.imagekit.io") {
            const parts = url.pathname.split("/").filter(Boolean);
            if (parts.length < 2) return null;
            if (!parts[1].startsWith("tr:")) parts.splice(1, 0, `tr:w-${width},q-72,f-jpg`);
            url.pathname = "/" + parts.join("/");
            return url.href;
        }
        // Cloudinary: insert a small jpg transform after /upload/
        if (url.pathname.includes("/upload/")) {
            url.pathname = url.pathname.replace("/upload/", `/upload/w_${width},q_72,f_jpg/`);
            return url.href;
        }
        return null;
    } catch (_) {
        return null;
    }
}

function dominantColors(buffer, max = 6) {
    const { width, height, data } = jpeg.decode(buffer, { useTArray: true, maxResolutionInMP: 4 });
    if (!width || !height || !data) return [];
    const buckets = new Map();
    const step = Math.max(1, Math.floor((width * height) / 4000));
    for (let i = 0; i < width * height; i += step) {
        const o = i * 4;
        const r = data[o], g = data[o + 1], b = data[o + 2];
        // Quantize to 4 bits per channel so near-identical pixels merge.
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const entry = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
        entry.count += 1; entry.r += r; entry.g += g; entry.b += b;
        buckets.set(key, entry);
    }
    return [...buckets.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, max)
        .map(e => {
            const hex = v => Math.round(v / e.count).toString(16).padStart(2, "0");
            return `#${hex(e.r)}${hex(e.g)}${hex(e.b)}`;
        });
}

async function extractColorsForUrl(imageUrl, fetchImpl = fetch) {
    const thumb = smallThumbUrl(imageUrl);
    if (!thumb) return [];
    const response = await fetchImpl(thumb, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return [];
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > 2_000_000) return [];
    return dominantColors(buffer);
}

module.exports = { smallThumbUrl, dominantColors, extractColorsForUrl };
