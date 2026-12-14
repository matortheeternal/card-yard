// Shared by the browser (<ca-card>) and the build (server-rendered tiles),
// so this module must not touch the DOM.

export const DEFAULT_THUMBNAIL_WIDTH = 300;

export function getThumbnailUrl(fullImageUrl, width) {
    return [
        'https://wsrv.nl/?url=',
        encodeURIComponent(fullImageUrl),
        '&w=',
        width.toString(),
        '&output=webp'
    ].join('');
}

// Returns the URL to display for a card image: a thumbnail when a width is
// given, otherwise the full image.
export function getDisplayImageUrl(fullImageUrl, thumbnailWidth) {
    return thumbnailWidth
        ? getThumbnailUrl(fullImageUrl, thumbnailWidth)
        : fullImageUrl;
}
