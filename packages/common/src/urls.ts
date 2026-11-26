/** Strips a trailing slash so callers can join paths with a plain template string. */
export const serviceUrl = (url: string) => url.replace(/\/+$/, '');
