// Fixture files are kept for development, but never treated as a real listing.
export const isPublicListing = (item) => item?.isDemo === false
  && ['approved', 'published'].includes(item.contentStatus);
