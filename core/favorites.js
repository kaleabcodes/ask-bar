// Persistent favorites contain only stable references, never clipboard text,
// command output or executable command bodies. Pure JS for validation tests.
export function normalizeFavorites(text) {
    try {
        const data = JSON.parse(text);
        if (!Array.isArray(data))
            return [];
        const seen = new Set();
        return data.filter(item => {
            if (!item || typeof item.id !== 'string' || typeof item.title !== 'string' ||
                !/^(app:.+|cmd:.+|settings:.+|file:\/.*)$/.test(item.id) || seen.has(item.id))
                return false;
            seen.add(item.id);
            return true;
        }).map(({id, title, isFolder, isProject}) => ({
            id, title, ...(id.startsWith('file:') ? {isFolder: Boolean(isFolder), isProject: Boolean(isProject)} : {}),
        }));
    } catch {
        return [];
    }
}

export function toggleFavorite(favorites, item) {
    return normalizeFavorites(JSON.stringify(favorites.some(f => f.id === item.id)
        ? favorites.filter(f => f.id !== item.id) : [...favorites, item]));
}

/**
 * The empty bar: your pins in order, the apps you use most, then the rest.
 * Each result appears once. Headings only show when there is more than one group.
 */
export function homeResults(favorites, frequent, apps, frequentCount) {
    const seen = new Set();
    const take = (list, section, count = Infinity) => {
        const fresh = list.filter(r => !seen.has(r.id)).slice(0, count);
        fresh.forEach(r => seen.add(r.id));
        return fresh.map(r => ({...r, section}));
    };
    const pins = take(favorites, 'Favorites');
    const used = take(frequent, 'Frequent', frequentCount);
    const rest = take(apps, 'More apps');
    if ([pins, used, rest].filter(group => group.length).length > 1)
        return [...pins, ...used, ...rest];
    return [...pins, ...used, ...rest].map(r => ({...r, section: undefined}));
}
