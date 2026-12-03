# WallpaperHub — Local language packs

WallpaperHub uses first-party language files stored in this repository. The browser downloads the selected JSON file from the WallpaperHub domain, stores it in IndexedDB (with a local-storage fallback), and reuses it on later visits. Page navigation does not call an external translation provider, BytePlus, Google Translate, or a translation API.

## Language packs

- Arabic (ar) is the source language and the default.
- The first downloadable packs are English (en), French (fr), Spanish (es), German (de), Portuguese (pt), Simplified Chinese (zh), Turkish (tr), Russian (ru), Japanese (ja), and Hindi (hi).
- locales/manifest.json catalogs 106 language variants. Languages without a published pack are shown as Coming soon and cannot be selected yet; they are not falsely presented as translated.
- A pack is a single JSON file at locales/<code>.json. Its translations object maps an exact Arabic source phrase to its translation. Empty values intentionally fall back to the original Arabic text.
- The selected pack is downloaded once per version and saved on the visitor's device. A version change downloads the updated pack and replaces the cached copy.

## Automatic catalog growth for new pages

The GitHub Action .github/workflows/sync-locales.yml runs when HTML pages change on main. It executes scripts/sync-locales.js, scans visible HTML text and translatable attributes (placeholder, title, aria-label, and alt), and merges newly discovered Arabic strings into locales/source.json and every active language pack.

New strings are inserted with an empty translation value. This is deliberate: adding a page automatically expands each pack's translation catalog, but accurate translations still need to be written and reviewed. Until a translation is supplied, the visitor sees the Arabic original rather than invented or broken text. The script preserves all existing translations.

Run the catalog sync manually after adding or changing an HTML page: npm run sync:locales

## Adding a language

1. Add its code, native name, display name, direction, and available=true to locales/manifest.json.
2. Create locales/<code>.json using the same shape as the existing packs.
3. Run npm run sync:locales to add every discovered source string as an empty entry without overwriting translations.
4. Fill and review the translation values before announcing the pack as ready.
5. Bump VERSION in language.js when changing the runtime/pack cache format, and update the pack version in the sync script when publishing a new pack revision.

## Behaviour and limitations

- The system supports left-to-right and right-to-left language direction.
- Translations are applied to known text nodes and selected accessibility attributes, including content inserted after page load.
- Editable fields, code, SVG, icons, and elements marked data-no-translate are not modified.
- User-generated content and new text without a catalog entry remain unchanged; this avoids translating personal posts or names by mistake.
- No third-party translation service is needed at runtime. New languages are enabled only after their local JSON pack exists and has been reviewed.
