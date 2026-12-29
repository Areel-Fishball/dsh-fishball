/**
 * Fishball recommendations (DESIGN §10f). The Plugins tab and first-run guide read
 * recommendedList(); the core persona groups RECOMMENDED_PLUGINS by category.
 * Names are unversioned. Listing a plugin never installs or removes it.
 */
export const RECOMMENDED_CATEGORY = Object.freeze({ memory: 'memory' })
const HIGHLIGHTED = Object.freeze([RECOMMENDED_CATEGORY.memory])

const NPM_PAGE = 'https://www.npmjs.com/package/'

/** The optional note metadata of an entry, as an object to spread: empty when there is no note. */
const noteOf = (item) => (item.noteKey === undefined ? {} : { noteKey: item.noteKey })

/**
 * One npm entry: its spec is its package name, and its source is its npm page.
 * `options.noteKey` (optional) names a message-dictionary key for a note shown under the entry
 * (task B6). The key is data only: the dictionaries and its drawing belong to the
 * presentation owner (RP), so an entry without it keeps exactly its earlier shape.
 */
const npm = (category, packageName, options = {}) => Object.freeze({
  category, packageName, spec: packageName, source: NPM_PAGE + packageName, ...noteOf(options),
})

/** The list, in display order within each category. */
export const RECOMMENDED_PLUGINS = Object.freeze([
  npm(RECOMMENDED_CATEGORY.memory, 'dsh-mnemon', { noteKey: 'settings.recommendedNote.mnemon' }),
])


/**
 * The fixed list as the child's Fishball Recommended tab reads it (V2 RP). It carries no catalog
 * state: the tab decides Install/Installed from the child's own native bundle inventory.
 * @returns {{highlighted: string[], categories: {category: string, plugins: {packageName: string,
 *   spec: string, source: string, noteKey?: string}[]}[]}} a fresh JSON-safe copy.
 */
export function recommendedList() {
  const groups = Object.fromEntries(Object.values(RECOMMENDED_CATEGORY).map((category) => [category, []]))
  for (const { category, ...entry } of RECOMMENDED_PLUGINS) groups[category].push(entry)
  return {
    highlighted: [...HIGHLIGHTED],
    categories: Object.entries(groups).map(([category, plugins]) => ({ category, plugins })),
  }
}
